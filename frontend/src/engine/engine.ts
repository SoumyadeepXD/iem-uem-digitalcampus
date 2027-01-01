import {
  DEFAULT_VIEWER_CONFIG,
  fetchPath,
  type PathOut,
  type RouteResponse,
  type ViewerConfig,
} from '../api/client'
import { getMoves, type ComputedMove } from '../lib/moves'
import { formatNodeId, parseNodeId } from '../store/useViewerStore'
import { BitmapLRUCache, type DecodedFrame, type FrameTier } from './cache'
import { blendParams } from './blend'
import { globalPerf } from './perf'
import { CanvasRenderer } from './renderer'
import {
  RequestScheduler,
  planSchedule,
  tierUrl,
  type LoaderTransport,
  type ScheduledItem,
} from './scheduler'
import { Walker, bestReady, countBufferedAhead } from './walker'

export type EngineEvent = 'node' | 'moves' | 'buffering' | 'route'

export interface NodeSnapshot {
  nodeId: string
  path: PathOut
  idx: number
  s: number
  x: number
  y: number
  heading: number
  dir: 1 | -1
  mode: string
  buffering: boolean
}

export interface RouteStatus {
  route: RouteResponse | null
  playing: boolean
  legIndex: number
  arrived: boolean
  speedMultiplier: number
}

export function createUrlSyncer(syncMs: number) {
  let lastSync = 0
  return (nodeId: string, force = false) => {
    const now = performance.now()
    if (!force && now - lastSync < syncMs) return
    lastSync = now
    try {
      window.history.replaceState(null, '', `/v/${encodeURIComponent(nodeId)}`)
    } catch {
      // Safari SecurityError guard
    }
  }
}

export class WalkthroughEngine {
  private cfg: ViewerConfig = DEFAULT_VIEWER_CONFIG
  private cache: BitmapLRUCache
  private walker: Walker
  private scheduler: RequestScheduler
  private renderer: CanvasRenderer
  private pathCache = new Map<string, PathOut>()
  private inflightPaths = new Map<string, Promise<PathOut>>()
  private worker: Worker | null = null
  private mainAborts = new Map<string, AbortController>()

  private listeners: Record<EngineEvent, Set<() => void>> = {
    node: new Set(),
    moves: new Set(),
    buffering: new Set(),
    route: new Set(),
  }

  private settled = false
  private settleTimer: number | null = null
  private rafId: number | null = null
  private lastTickTs = 0
  private lastHudEmitTs = 0
  private lastTargetIdx = -1
  private lastRenderedKey = ''
  private pendingDiscreteFade = false
  private buffering = false
  private verticalBusy = false
  private verticalTransitionHandler:
    | ((targetNodeId: string, toLevelId: string, floorsCrossed: number) => Promise<void>)
    | null = null
  private syncUrl = createUrlSyncer(1000)

  private routeState: RouteStatus = {
    route: null,
    playing: false,
    legIndex: 0,
    arrived: false,
    speedMultiplier: 1,
  }

  private curNodeSnap: NodeSnapshot | null = null
  private curMovesSnap: ComputedMove[] = []

  constructor() {
    this.cache = new BitmapLRUCache(this.cfg.cache_budget_mb, this.cfg.full_res_cache_count)
    this.walker = new Walker(this.cfg.walk_speed_mps, this.cfg.min_buffer_nodes)
    this.renderer = new CanvasRenderer(() => globalPerf.recordDraw())

    const transport: LoaderTransport = {
      load: (item) => this.dispatchLoad(item),
      cancel: (key) => this.dispatchCancel(key),
    }
    this.scheduler = new RequestScheduler(transport, this.cfg.max_inflight)

    if (typeof Worker !== 'undefined' && typeof createImageBitmap !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./frameWorker.ts', import.meta.url), { type: 'module' })
        this.worker.onmessage = (ev) => this.onWorkerMessage(ev.data)
      } catch {
        this.worker = null
      }
    }
  }

  configure(cfg: ViewerConfig): void {
    this.cfg = cfg
    this.cache.configure(cfg.cache_budget_mb, cfg.full_res_cache_count)
    this.walker.configure(cfg.walk_speed_mps, cfg.min_buffer_nodes)
    this.scheduler.configure(cfg.max_inflight)
    this.syncUrl = createUrlSyncer(cfg.url_sync_ms)
  }

  attachCanvas(canvas: HTMLCanvasElement | null): void {
    this.renderer.attach(canvas)
    if (canvas) {
      this.startLoop()
    }
  }

  resize(): void {
    this.renderer.resize()
  }

  setZoomPan(zoom: number, panX: number, panY: number): void {
    this.renderer.setZoomPan(zoom, panX, panY)
  }

  subscribe(event: EngineEvent, cb: () => void): () => void {
    this.listeners[event].add(cb)
    return () => {
      this.listeners[event].delete(cb)
    }
  }

  private emit(event: EngineEvent): void {
    for (const cb of this.listeners[event]) cb()
  }

  getNodeSnapshot(): NodeSnapshot | null {
    return this.curNodeSnap
  }

  getMovesSnapshot(): ComputedMove[] {
    return this.curMovesSnap
  }

  getRouteStatus(): RouteStatus {
    return this.routeState
  }

  isBuffering(): boolean {
    return this.buffering
  }

  getPath(pathId: string): PathOut | undefined {
    return this.pathCache.get(pathId)
  }

  async ensurePath(pathId: string): Promise<PathOut> {
    const cached = this.pathCache.get(pathId)
    if (cached) return cached
    const existing = this.inflightPaths.get(pathId)
    if (existing) return existing
    const p = fetchPath(pathId)
      .then((data) => {
        this.pathCache.set(pathId, data)
        return data
      })
      .finally(() => {
        this.inflightPaths.delete(pathId)
      })
    this.inflightPaths.set(pathId, p)
    return p
  }

  async goTo(nodeId: string, dirOverride?: 1 | -1, discrete = true): Promise<void> {
    const parsed = parseNodeId(nodeId)
    if (!parsed) throw new Error(`Invalid node id: ${nodeId}`)
    const path = await this.ensurePath(parsed.pathId)
    if (parsed.idx >= path.node_count) throw new Error(`Node ${nodeId} not found`)

    const dir = dirOverride ?? (this.walker.state.pathId === path.id ? this.walker.state.dir : 1)
    const targetNodeId = formatNodeId(path.id, parsed.idx)
    if (discrete) {
      const warm = Boolean(
        this.cache.get(`${targetNodeId}:f`) ||
          this.cache.get(`${targetNodeId}:m`) ||
          this.cache.get(`${targetNodeId}:t`),
      )
      globalPerf.markTapStart(warm)
    }
    globalPerf.setNominalFramesPerSec(this.cfg.walk_speed_mps / Math.max(0.1, path.spacing_m))
    this.walker.setPath(path, parsed.idx, dir)
    this.renderer.resetZoomPan()
    this.pendingDiscreteFade = discrete
    this.lastTargetIdx = parsed.idx
    this.settled = false
    this.scheduleSettle()
    this.refreshSnapshots(true)
    this.syncUrl(formatNodeId(path.id, parsed.idx), true)
    this.runScheduler(false)
    this.tryDrawBest()
  }

  step(dir: 1 | -1): void {
    if (this.verticalBusy) return
    const path = this.pathCache.get(this.walker.state.pathId)
    if (!path) return
    if (this.routeState.playing) this.pause()

    const prevIdx = this.walker.state.targetIdx
    const nextIdx = this.walker.step(path, dir)
    if (nextIdx === prevIdx) return

    const nextNodeId = formatNodeId(path.id, nextIdx)
    const warm = Boolean(
      this.cache.get(`${nextNodeId}:f`) ||
        this.cache.get(`${nextNodeId}:m`) ||
        this.cache.get(`${nextNodeId}:t`),
    )
    globalPerf.markTapStart(warm)

    this.renderer.resetZoomPan()
    this.pendingDiscreteFade = true
    this.lastTargetIdx = nextIdx
    this.settled = false
    this.scheduleSettle()
    this.refreshSnapshots(true)
    this.syncUrl(formatNodeId(path.id, nextIdx), true)
    this.runScheduler(false)
    this.tryDrawBest()
  }

  startWalk(dir: 1 | -1): void {
    if (this.verticalBusy) return
    if (this.routeState.playing) this.pause()
    globalPerf.resetWindow()
    this.clearSettle()
    this.settled = false
    this.pendingDiscreteFade = false
    this.walker.startWalk(dir, 'walking')
    this.runScheduler(true)
  }

  stopWalk(): void {
    if (this.walker.state.mode === 'idle') return
    this.walker.stopWalk()
    this.buffering = false
    this.emit('buffering')
    this.scheduleSettle()
    this.refreshSnapshots(true)
    const snap = this.curNodeSnap
    if (snap) this.syncUrl(snap.nodeId, true)
    this.runScheduler(false)
    this.tryDrawBest()
  }

  async take(move: ComputedMove): Promise<void> {
    if (this.verticalBusy) return
    const dir: 1 | -1 = move.rw || move.k === 'back' ? -1 : 1
    await this.goTo(move.to, move.k === 'forward' ? 1 : move.k === 'back' ? -1 : dir, true)
  }

  isVerticalBusy(): boolean {
    return this.verticalBusy
  }

  setVerticalTransitionHandler(
    handler:
      | ((targetNodeId: string, toLevelId: string, floorsCrossed: number) => Promise<void>)
      | null,
  ): void {
    this.verticalTransitionHandler = handler
  }

  isNodeDecoded(nodeId: string): boolean {
    return Boolean(this.cache.get(`${nodeId}:m`) || this.cache.get(`${nodeId}:f`))
  }

  prefetchVerticalTarget(targetNodeId: string): void {
    const parsed = parseNodeId(targetNodeId)
    if (!parsed) return
    void this.ensurePath(parsed.pathId).then((path) => {
      const pathTiers = path.tiers ?? ['f', 't']
      const tiers: FrameTier[] = pathTiers.includes('m') ? ['m', 'f'] : ['f']
      const items: ScheduledItem[] = []
      for (let i = 0; i <= 3; i += 1) {
        const idx = parsed.idx + i
        if (idx >= path.node_count) break
        const nid = formatNodeId(path.id, idx)
        for (const tier of tiers) {
          const key = `${nid}:${tier}`
          if (this.cache.get(key)) continue
          items.push({
            key,
            nodeId: nid,
            url: tierUrl(path, idx, tier),
            tier,
            prio: i * 2 + (tier === 'm' ? 0 : 1),
          })
        }
      }
      if (items.length > 0) {
        this.scheduler.update(items, this.cache)
      }
    }).catch(() => undefined)
  }

  async takeVertical(
    targetNodeId: string,
    runTransition: () => Promise<void>,
    fromRoute = false,
  ): Promise<void> {
    if (this.verticalBusy) return
    if (!fromRoute && this.routeState.playing) this.pause()
    this.walker.stopWalk()
    this.verticalBusy = true
    this.buffering = false
    this.emit('buffering')
    try {
      this.prefetchVerticalTarget(targetNodeId)
      await runTransition()
    } finally {
      this.verticalBusy = false
    }
  }

  async playRoute(route: RouteResponse, speedMultiplier = 1): Promise<void> {
    if (route.segments.length === 0) return
    await Promise.all(route.segments.slice(0, 2).map((s) => this.ensurePath(s.path_id)))
    this.routeState = {
      route,
      playing: true,
      legIndex: 0,
      arrived: false,
      speedMultiplier,
    }
    this.emit('route')
    const seg0 = route.segments[0]
    await this.goTo(formatNodeId(seg0.path_id, seg0.from_idx), seg0.step, true)
    this.walker.startWalk(seg0.step, 'autowalk')
    this.runScheduler(true)
  }

  pause(): void {
    if (!this.routeState.playing) return
    this.routeState = { ...this.routeState, playing: false }
    this.walker.stopWalk()
    this.emit('route')
    this.scheduleSettle()
    this.refreshSnapshots(true)
  }

  resume(): void {
    if (!this.routeState.route || this.routeState.arrived) return
    const seg = this.routeState.route.segments[this.routeState.legIndex]
    if (!seg) return
    this.routeState = { ...this.routeState, playing: true }
    this.walker.startWalk(seg.step, 'autowalk')
    this.emit('route')
    this.runScheduler(true)
  }

  clearRoute(): void {
    this.walker.stopWalk()
    this.routeState = { route: null, playing: false, legIndex: 0, arrived: false, speedMultiplier: 1 }
    this.emit('route')
  }

  setRouteSpeed(speedMultiplier: number): void {
    this.routeState = { ...this.routeState, speedMultiplier }
    this.emit('route')
  }

  private scheduleSettle(): void {
    this.clearSettle()
    this.settleTimer = window.setTimeout(() => {
      this.settled = true
      if (this.walker.state.mode === 'stepping') {
        this.walker.stopWalk()
      }
      this.runScheduler(false)
      this.tryDrawBest()
    }, this.cfg.settle_ms)
  }

  private clearSettle(): void {
    if (this.settleTimer !== null) {
      window.clearTimeout(this.settleTimer)
      this.settleTimer = null
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return
    this.lastTickTs = performance.now()
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop)
      const dt = Math.min(0.1, Math.max(0, (now - this.lastTickTs) / 1000))
      this.lastTickTs = now

      const path = this.pathCache.get(this.walker.state.pathId)
      if (path && (this.walker.state.mode === 'walking' || this.walker.state.mode === 'autowalk')) {
        const mult = this.walker.state.mode === 'autowalk' ? this.routeState.speedMultiplier : 1
        const res = this.walker.tick(dt, path, this.cache, mult)

        if (res.buffering !== this.buffering) {
          this.buffering = res.buffering
          this.emit('buffering')
        }

        if (this.walker.state.targetIdx !== this.lastTargetIdx) {
          this.lastTargetIdx = this.walker.state.targetIdx
          this.renderer.resetZoomPan()
          this.runScheduler(true)
          const nid = formatNodeId(path.id, this.walker.state.targetIdx)
          this.syncUrl(nid, false)
        }

        this.tryDrawBest()
        this.renderer.renderNow()

        if (now - this.lastHudEmitTs >= 1000 / Math.max(1, this.cfg.hud_hz)) {
          this.refreshSnapshots(false)
        }

        if (res.hitEnd) {
          if (this.walker.state.mode === 'autowalk') {
            void this.advanceRouteLeg()
          } else {
            this.stopWalk()
          }
        }
      }
    }
    this.rafId = requestAnimationFrame(loop)
  }

  private async advanceRouteLeg(): Promise<void> {
    const r = this.routeState.route
    if (!r) return
    const nextLeg = this.routeState.legIndex + 1
    if (nextLeg >= r.segments.length) {
      this.walker.stopWalk()
      this.routeState = { ...this.routeState, playing: false, arrived: true }
      this.emit('route')
      this.refreshSnapshots(true)
      const snap = this.curNodeSnap
      if (snap) this.syncUrl(snap.nodeId, true)
      return
    }
    const prevLeg = this.routeState.legIndex
    const transition = r.transitions.find((t) => t.after_segment === prevLeg)
    this.routeState = { ...this.routeState, legIndex: nextLeg }
    this.emit('route')
    const seg = r.segments[nextLeg]
    const targetNodeId = formatNodeId(seg.path_id, seg.from_idx)
    if (transition?.kind === 'lift' && this.verticalTransitionHandler) {
      const prevPath = this.pathCache.get(r.segments[prevLeg].path_id)
      const nextPath = await this.ensurePath(seg.path_id)
      const fromOrder = prevPath ? Number(prevPath.floor.replace(/\D/g, '') || 0) : 0
      const toOrder = Number(nextPath.floor.replace(/\D/g, '') || 0)
      const floorsCrossed = Math.max(1, Math.abs(toOrder - fromOrder))
      await this.takeVertical(
        targetNodeId,
        () => this.verticalTransitionHandler!(targetNodeId, nextPath.level_id, floorsCrossed),
        true,
      )
      // ensure step direction matches segment
      const parsed = parseNodeId(targetNodeId)
      if (parsed) {
        this.walker.state.dir = seg.step
      }
    } else {
      await this.goTo(targetNodeId, seg.step, true)
    }
    if (this.routeState.playing) {
      this.walker.startWalk(seg.step, 'autowalk')
      this.runScheduler(true)
    }
  }

  private refreshSnapshots(emitMoves: boolean): void {
    const path = this.pathCache.get(this.walker.state.pathId)
    if (!path) return
    const idx = this.walker.state.targetIdx
    const row = path.nodes[idx]
    if (!row) return
    const nid = formatNodeId(path.id, idx)
    this.curNodeSnap = {
      nodeId: nid,
      path,
      idx,
      s: this.walker.state.s,
      x: Number(row[1]),
      y: Number(row[2]),
      heading: Number(row[4]),
      dir: this.walker.state.dir,
      mode: this.walker.state.mode,
      buffering: this.buffering,
    }
    this.lastHudEmitTs = performance.now()
    this.emit('node')
    if (emitMoves) {
      this.curMovesSnap = getMoves(path, idx)
      this.emit('moves')
    }
  }

  private runScheduler(moving: boolean): void {
    const path = this.pathCache.get(this.walker.state.pathId)
    if (!path) return

    const plan = planSchedule({
      path,
      targetIdx: this.walker.state.targetIdx,
      dir: this.walker.state.dir,
      moving,
      settled: this.settled,
      lookaheadS: this.cfg.lookahead_s,
      walkSpeedMps: this.cfg.walk_speed_mps,
      thumbWindowNodes: this.cfg.thumb_window_nodes,
      pathCache: this.pathCache,
    })

    for (const pid of plan.pathIdsToPrefetch) {
      void this.ensurePath(pid)
    }
    if (this.routeState.route) {
      const nextLeg = this.routeState.route.segments[this.routeState.legIndex + 1]
      if (nextLeg && !this.pathCache.has(nextLeg.path_id)) {
        void this.ensurePath(nextLeg.path_id)
      }
    }

    this.cache.setPinned(plan.pinnedKeys)
    this.scheduler.update(plan.items, this.cache)

    const ahead = countBufferedAhead(path, this.walker.state.targetIdx, this.walker.state.dir, this.cache, 10)
    globalPerf.setBufferStats(ahead, this.scheduler.inflightCount, this.cache.bytesUsed)
  }

  private tryDrawBest(): void {
    const path = this.pathCache.get(this.walker.state.pathId)
    if (!path || path.nodes.length === 0) return

    const mode = this.walker.state.mode
    const dir = this.walker.state.dir
    if (mode === 'walking' || mode === 'autowalk') {
      const s = this.walker.state.s
      const nodes = path.nodes
      let fromIdx = this.walker.state.targetIdx
      let toIdx = fromIdx
      if (dir === 1) {
        let i = 0
        while (i + 1 < nodes.length && Number(nodes[i + 1][3]) <= s) i++
        fromIdx = i
        toIdx = Math.min(nodes.length - 1, i + 1)
      } else {
        let i = nodes.length - 1
        while (i - 1 >= 0 && Number(nodes[i - 1][3]) >= s) i--
        fromIdx = i
        toIdx = Math.max(0, i - 1)
      }

      const fromReady = bestReady(path, fromIdx, dir, mode, this.settled, this.cache)
      if (!fromReady) return
      const fromKey = `${fromReady.nodeId}:${fromReady.tier}`
      const fromEntry = this.cache.get(fromKey)
      if (!fromEntry) return

      const toNodeId = formatNodeId(path.id, toIdx)
      const toEntry =
        toIdx !== fromIdx
          ? this.cache.get(`${toNodeId}:f`) ?? this.cache.get(`${toNodeId}:m`) ?? null
          : null

      const sFrom = Number(nodes[fromIdx][3])
      const sTo = Number(nodes[toIdx][3])
      const bp = toEntry
        ? blendParams(sFrom, sTo, s, dir, this.cfg.blend_zoom)
        : { u: 0, fromScale: 1, fromAlpha: 1, toScale: 1, toAlpha: 0 }

      this.lastRenderedKey = fromKey
      this.renderer.setMotionBlend({
        fromFrame: fromEntry.bitmap,
        toFrame: toEntry ? toEntry.bitmap : null,
        fromScale: bp.fromScale,
        toScale: bp.toScale,
        toAlpha: bp.toAlpha,
      })
      globalPerf.recordWalkRender(fromKey, Boolean(toEntry && bp.u > 0 && bp.u < 1), true)
      return
    }

    const ready = bestReady(
      path,
      this.walker.state.targetIdx,
      dir,
      mode,
      this.settled,
      this.cache,
    )
    if (!ready) return
    const key = `${ready.nodeId}:${ready.tier}`
    if (key === this.lastRenderedKey) return
    const entry = this.cache.get(key)
    if (!entry) return
    this.lastRenderedKey = key
    const fade = this.pendingDiscreteFade ? this.cfg.crossfade_ms : 0
    this.pendingDiscreteFade = false
    globalPerf.recordWalkRender(key, false, false)
    this.renderer.draw(entry.bitmap, fade, fade > 0 ? this.cfg.blend_zoom : 0)
  }

  private dispatchLoad(item: ScheduledItem): void {
    const enqueuedAt = performance.now()
    if (this.worker) {
      this.worker.postMessage({
        type: 'load',
        key: item.key,
        url: item.url,
        tier: item.tier,
        enqueuedAt,
      })
      return
    }
    // Fallback main-thread Image + decode()
    const ctrl = new AbortController()
    this.mainAborts.set(item.key, ctrl)
    const img = new Image()
    img.src = item.url
    const t0 = performance.now()
    const done = (ok: boolean) => {
      this.mainAborts.delete(item.key)
      if (!ctrl.signal.aborted && ok) {
        globalPerf.recordDecode(performance.now() - t0)
        const parsed = parseNodeId(item.nodeId)
        if (parsed) {
          this.cache.set(item.nodeId, item.tier, img as DecodedFrame)
          this.tryDrawBest()
        this.renderer.renderNow()
        }
      }
      this.scheduler.onDone(item.key, this.cache)
    }
    if (typeof img.decode === 'function') {
      img.decode().then(() => done(true)).catch(() => done(false))
    } else {
      img.onload = () => done(true)
      img.onerror = () => done(false)
    }
  }

  private dispatchCancel(key: string): void {
    if (this.worker) {
      this.worker.postMessage({ type: 'cancel', key })
      return
    }
    const ctrl = this.mainAborts.get(key)
    if (ctrl) {
      ctrl.abort()
      this.mainAborts.delete(key)
    }
  }

  private onWorkerMessage(msg: {
    type: string
    key: string
    tier: FrameTier
    bitmap?: ImageBitmap
    queueWaitMs?: number
    decodeMs?: number
  }): void {
    if (msg.type === 'loaded' && msg.bitmap) {
      if (msg.queueWaitMs != null) globalPerf.recordQueueWait(msg.queueWaitMs)
      if (msg.decodeMs != null) globalPerf.recordDecode(msg.decodeMs)
      const sep = msg.key.lastIndexOf(':')
      const nodeId = msg.key.slice(0, sep)
      this.cache.set(nodeId, msg.tier, msg.bitmap)
      this.tryDrawBest()
    }
    this.scheduler.onDone(msg.key, this.cache)
    const path = this.pathCache.get(this.walker.state.pathId)
    if (path) {
      const ahead = countBufferedAhead(path, this.walker.state.targetIdx, this.walker.state.dir, this.cache, 10)
      globalPerf.setBufferStats(ahead, this.scheduler.inflightCount, this.cache.bytesUsed)
    }
  }

  destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    this.clearSettle()
    this.scheduler.clear()
    this.renderer.destroy()
    this.cache.clear()
    this.worker?.terminate()
  }
}

export const globalEngine = new WalkthroughEngine()
