import type { PathOut } from '../api/client'
import { formatNodeId } from '../store/useViewerStore'
import { frameCacheKey, type BitmapLRUCache, type FrameTier } from './cache'

export type WalkMode = 'idle' | 'stepping' | 'walking' | 'autowalk'

export interface WalkerState {
  pathId: string
  s: number
  dir: 1 | -1
  mode: WalkMode
  L: number
  targetIdx: number
}

export interface ReadyFrame {
  nodeId: string
  idx: number
  tier: FrameTier
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

export function nodeNearest(path: PathOut, s: number): number {
  const nodes = path.nodes
  if (nodes.length === 0) return 0
  let lo = 0
  let hi = nodes.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (Number(nodes[mid][3]) < s) lo = mid + 1
    else hi = mid
  }
  if (lo > 0) {
    const d1 = Math.abs(Number(nodes[lo][3]) - s)
    const d0 = Math.abs(Number(nodes[lo - 1][3]) - s)
    if (d0 <= d1) return lo - 1
  }
  return lo
}

export function countBufferedAhead(
  path: PathOut,
  targetIdx: number,
  dir: 1 | -1,
  cache: BitmapLRUCache,
  limit = 10,
): number {
  let count = 0
  for (let i = 1; i <= limit; i++) {
    const idx = targetIdx + dir * i
    if (idx < 0 || idx >= path.node_count) break
    const nid = formatNodeId(path.id, idx)
    if (cache.has(frameCacheKey(nid, 'm')) || cache.has(frameCacheKey(nid, 'f'))) {
      count += 1
    } else {
      break
    }
  }
  return count
}

export function bestReady(
  path: PathOut,
  targetIdx: number,
  dir: 1 | -1,
  mode: WalkMode,
  settled: boolean,
  cache: BitmapLRUCache,
): ReadyFrame | null {
  const targetId = formatNodeId(path.id, targetIdx)

  // 1. (target, f) if decoded and settled
  if (settled && cache.has(frameCacheKey(targetId, 'f'))) {
    return { nodeId: targetId, idx: targetIdx, tier: 'f' }
  }

  // 2. (target, m) or (target, f) if path has no move tier
  if (cache.has(frameCacheKey(targetId, 'm'))) {
    return { nodeId: targetId, idx: targetIdx, tier: 'm' }
  }
  if (cache.has(frameCacheKey(targetId, 'f'))) {
    return { nodeId: targetId, idx: targetIdx, tier: 'f' }
  }

  // 3. Nearest decoded (idx, m or f) within 2 nodes BEHIND target in walking direction
  for (let back = 1; back <= 2; back++) {
    const idx = targetIdx - dir * back
    if (idx < 0 || idx >= path.node_count) continue
    const nid = formatNodeId(path.id, idx)
    if (cache.has(frameCacheKey(nid, 'm'))) {
      return { nodeId: nid, idx, tier: 'm' }
    }
    if (cache.has(frameCacheKey(nid, 'f'))) {
      return { nodeId: nid, idx, tier: 'f' }
    }
  }

  // 4. When idle or stepping: if nothing decoded, show (target, t) immediately
  if (mode === 'idle' || mode === 'stepping') {
    if (cache.has(frameCacheKey(targetId, 't'))) {
      return { nodeId: targetId, idx: targetIdx, tier: 't' }
    }
  }

  // Otherwise keep currently displayed frame (never show a thumb while walking)
  return null
}

export class Walker {
  state: WalkerState = {
    pathId: '',
    s: 0,
    dir: 1,
    mode: 'idle',
    L: 0,
    targetIdx: 0,
  }

  private walkSpeedMps: number
  private minBufferNodes: number

  constructor(walkSpeedMps = 2.0, minBufferNodes = 2) {
    this.walkSpeedMps = walkSpeedMps
    this.minBufferNodes = minBufferNodes
  }

  configure(walkSpeedMps: number, minBufferNodes: number): void {
    this.walkSpeedMps = walkSpeedMps
    this.minBufferNodes = minBufferNodes
  }

  setPath(path: PathOut, idx: number, dir: 1 | -1 = 1): void {
    const clampedIdx = clamp(idx, 0, Math.max(0, path.node_count - 1))
    const s = path.nodes[clampedIdx] ? Number(path.nodes[clampedIdx][3]) : 0
    this.state = {
      pathId: path.id,
      s,
      dir,
      mode: 'idle',
      L: path.length_m,
      targetIdx: clampedIdx,
    }
  }

  step(path: PathOut, dir: 1 | -1): number {
    const nextIdx = clamp(this.state.targetIdx + dir, 0, Math.max(0, path.node_count - 1))
    const s = path.nodes[nextIdx] ? Number(path.nodes[nextIdx][3]) : this.state.s
    this.state.dir = dir
    this.state.mode = 'stepping'
    this.state.s = s
    this.state.targetIdx = nextIdx
    return nextIdx
  }

  startWalk(dir: 1 | -1, mode: 'walking' | 'autowalk' = 'walking'): void {
    this.state.dir = dir
    this.state.mode = mode
  }

  stopWalk(): void {
    this.state.mode = 'idle'
  }

  /** Advance continuous position. Returns { hitEnd, buffering, k }. */
  tick(
    dtSec: number,
    path: PathOut,
    cache: BitmapLRUCache,
    speedMultiplier = 1,
  ): { hitEnd: boolean; buffering: boolean; k: number } {
    if (this.state.mode !== 'walking' && this.state.mode !== 'autowalk') {
      return { hitEnd: false, buffering: false, k: 1 }
    }

    const ahead = countBufferedAhead(path, this.state.targetIdx, this.state.dir, cache, this.minBufferNodes + 2)
    const k = clamp(ahead / Math.max(1, this.minBufferNodes), 0.15, 1.0)
    const buffering = k < 1.0

    let nextS = this.state.s + this.state.dir * this.walkSpeedMps * speedMultiplier * k * dtSec
    let hitEnd = false

    if (nextS <= 0) {
      nextS = 0
      hitEnd = true
    } else if (nextS >= this.state.L) {
      nextS = this.state.L
      hitEnd = true
    }

    this.state.s = nextS
    this.state.targetIdx = nodeNearest(path, nextS)
    if (hitEnd && this.state.mode === 'walking') {
      this.state.mode = 'idle'
    }

    return { hitEnd, buffering, k }
  }
}
