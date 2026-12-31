import type { PathOut } from '../api/client'
import { formatNodeId, parseNodeId } from '../store/useViewerStore'
import { frameCacheKey, type BitmapLRUCache, type FrameTier } from './cache'

export interface ScheduledItem {
  key: string
  nodeId: string
  url: string
  tier: FrameTier
  prio: number
}

export function tierUrl(path: Pick<PathOut, 'frame_base' | 'tiers'>, idx: number, tier: FrameTier): string {
  const padded = String(idx).padStart(4, '0')
  if (tier === 'm') {
    const hasMove = (path.tiers ?? []).includes('m')
    return hasMove ? `${path.frame_base}${padded}_m.webp` : `${path.frame_base}${padded}.webp`
  }
  if (tier === 't') return `${path.frame_base}${padded}_t.webp`
  return `${path.frame_base}${padded}.webp`
}

export function effectiveMoveTier(path: Pick<PathOut, 'tiers'>): FrameTier {
  return (path.tiers ?? []).includes('m') ? 'm' : 'f'
}

export interface PlanOptions {
  path: PathOut
  targetIdx: number
  dir: 1 | -1
  moving: boolean
  settled: boolean
  lookaheadS: number
  walkSpeedMps: number
  thumbWindowNodes: number
  pathCache: Map<string, PathOut>
}

export interface PlannedSchedule {
  items: ScheduledItem[]
  pinnedKeys: Set<string>
  pathIdsToPrefetch: string[]
}

export function planSchedule(opts: PlanOptions): PlannedSchedule {
  const {
    path,
    targetIdx,
    dir,
    moving,
    settled,
    lookaheadS,
    walkSpeedMps,
    thumbWindowNodes,
    pathCache,
  } = opts

  const spacing = Math.max(0.2, path.spacing_m)
  const N = Math.ceil((lookaheadS * walkSpeedMps) / spacing) + 2
  const moveTier = effectiveMoveTier(path)

  const byKey = new Map<string, ScheduledItem>()
  const addItem = (p: PathOut, idx: number, tier: FrameTier, prio: number) => {
    if (idx < 0 || idx >= p.node_count) return
    const nid = formatNodeId(p.id, idx)
    const effectiveTier: FrameTier = tier === 'm' ? effectiveMoveTier(p) : tier
    const key = frameCacheKey(nid, effectiveTier)
    const existing = byKey.get(key)
    if (!existing || prio < existing.prio) {
      byKey.set(key, {
        key,
        nodeId: nid,
        url: tierUrl(p, idx, effectiveTier),
        tier: effectiveTier,
        prio,
      })
    }
  }

  const pinnedKeys = new Set<string>()
  const pin = (idx: number, tier: FrameTier) => {
    if (idx < 0 || idx >= path.node_count) return
    const nid = formatNodeId(path.id, idx)
    pinnedKeys.add(frameCacheKey(nid, tier))
  }
  pin(targetIdx, 'f')
  pin(targetIdx, moveTier)
  pin(targetIdx - dir, moveTier)
  for (let i = 1; i <= N; i++) {
    pin(targetIdx + dir * i, moveTier)
  }

  const pathIdsToPrefetch = new Set<string>()

  if (moving) {
    addItem(path, targetIdx, moveTier, 0)
    for (let i = 1; i <= N; i++) {
      addItem(path, targetIdx + dir * i, moveTier, i)
    }
  }

  if (settled) {
    addItem(path, targetIdx, 'f', 0)
    for (let i = 1; i <= 3; i++) {
      addItem(path, targetIdx + dir * i, 'f', 10 + i)
    }
    const explicit = path.moves?.[String(targetIdx)] ?? []
    for (const m of explicit) {
      const parsed = parseNodeId(m.to)
      if (!parsed) continue
      const tp = pathCache.get(parsed.pathId)
      if (!tp) {
        pathIdsToPrefetch.add(parsed.pathId)
      } else {
        addItem(tp, parsed.idx, 'm', 20)
      }
    }
    const halfWin = Math.floor(thumbWindowNodes / 2)
    for (let offset = -halfWin; offset <= halfWin; offset++) {
      const idx = targetIdx + offset
      if (idx >= 0 && idx < path.node_count) {
        addItem(path, idx, 't', 30 + Math.abs(offset))
      }
    }
  } else if (!moving) {
    // Idle but not yet settled: still ensure current thumb & move tier
    addItem(path, targetIdx, moveTier, 0)
    addItem(path, targetIdx, 't', 1)
  }

  const items = Array.from(byKey.values()).sort((a, b) => a.prio - b.prio)
  return {
    items,
    pinnedKeys,
    pathIdsToPrefetch: Array.from(pathIdsToPrefetch),
  }
}

export interface LoaderTransport {
  load(item: ScheduledItem): void
  cancel(key: string): void
}

export class RequestScheduler {
  private maxInflight: number
  private inflightKeys = new Set<string>()
  private queue: ScheduledItem[] = []
  private transport: LoaderTransport

  constructor(transport: LoaderTransport, maxInflight = 6) {
    this.transport = transport
    this.maxInflight = maxInflight
  }

  configure(maxInflight: number): void {
    this.maxInflight = maxInflight
  }

  update(wanted: ScheduledItem[], cache: BitmapLRUCache): void {
    const wantedSet = new Set(wanted.map((w) => w.key))

    // Cancel in-flight requests not in wanted
    for (const key of Array.from(this.inflightKeys)) {
      if (!wantedSet.has(key)) {
        this.transport.cancel(key)
        this.inflightKeys.delete(key)
      }
    }

    // Filter uncached & not inflight, sorted by prio
    this.queue = wanted
      .filter((w) => !cache.has(w.key) && !this.inflightKeys.has(w.key))
      .sort((a, b) => a.prio - b.prio)

    this.pump(cache)
  }

  onDone(key: string, cache: BitmapLRUCache): void {
    this.inflightKeys.delete(key)
    this.pump(cache)
  }

  private pump(cache: BitmapLRUCache): void {
    while (this.inflightKeys.size < this.maxInflight && this.queue.length > 0) {
      const next = this.queue.shift()!
      if (cache.has(next.key) || this.inflightKeys.has(next.key)) continue
      this.inflightKeys.add(next.key)
      this.transport.load(next)
    }
  }

  get inflightCount(): number {
    return this.inflightKeys.size
  }

  clear(): void {
    for (const k of Array.from(this.inflightKeys)) {
      this.transport.cancel(k)
    }
    this.inflightKeys.clear()
    this.queue = []
  }
}
