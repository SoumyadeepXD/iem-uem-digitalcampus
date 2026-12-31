import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PathOut } from '../api/client'
import { BitmapLRUCache, frameCacheKey, type DecodedFrame } from './cache'
import { createUrlSyncer } from './engine'
import { RequestScheduler, planSchedule, type LoaderTransport } from './scheduler'
import { Walker, bestReady } from './walker'

function makePath(count = 20, spacing = 1.0, tiers: string[] = ['t', 'm', 'f']): PathOut {
  return {
    id: 'p1',
    level_id: 'block1_g',
    zone: 'block1',
    floor: 'g',
    label_start: 'Start',
    label_end: 'End',
    length_m: (count - 1) * spacing,
    version: 1,
    spacing_m: spacing,
    node_count: count,
    frame_base: '/media/frames/p1/v1/',
    tiers,
    nodes: Array.from({ length: count }, (_, i) => [i, i * 10, 100, i * spacing, 90, 0]),
    twin_of: null,
    moves: {
      '5': [{ k: 'junction', to: 'p2:0000', b: 0, label: 'Branch', rw: false }],
    },
  }
}

function fakeBitmap(w = 960, h = 540): DecodedFrame & { close: ReturnType<typeof vi.fn> } {
  return { width: w, height: h, close: vi.fn() } as unknown as DecodedFrame & {
    close: ReturnType<typeof vi.fn>
  }
}

describe('Walker', () => {
  it('slows down with rubber band when buffer is thin and clamps at ends', () => {
    const p = makePath(20, 1.0)
    const cache = new BitmapLRUCache(96, 4)
    const w = new Walker(2.0, 2)
    w.setPath(p, 0, 1)
    w.startWalk(1)

    // 0 frames ahead -> k = 0.15
    const r0 = w.tick(0.5, p, cache)
    expect(r0.k).toBeCloseTo(0.15)
    expect(r0.buffering).toBe(true)
    expect(w.state.s).toBeCloseTo(0.15)

    // 2 frames ahead -> k = 1.0
    cache.set('p1:0001', 'm', fakeBitmap())
    cache.set('p1:0002', 'm', fakeBitmap())
    const r1 = w.tick(0.5, p, cache)
    expect(r1.k).toBeCloseTo(1.0)
    expect(r1.buffering).toBe(false)
    expect(w.state.s).toBeCloseTo(1.15)

    // Clamp at L
    w.tick(20.0, p, cache)
    expect(w.state.s).toBe(p.length_m)
    expect(w.state.mode).toBe('idle')

    // Reverse and clamp at 0
    w.startWalk(-1)
    w.tick(100.0, p, cache)
    expect(w.state.s).toBe(0)
    expect(w.state.mode).toBe('idle')
  })

  it('bestReady follows priority order and never returns thumb while walking', () => {
    const p = makePath(10, 1.0)
    const cache = new BitmapLRUCache(96, 4)

    cache.set('p1:0005', 't', fakeBitmap(320, 180))
    expect(bestReady(p, 5, 1, 'walking', false, cache)).toBeNull()
    expect(bestReady(p, 5, 1, 'idle', false, cache)?.tier).toBe('t')

    cache.set('p1:0004', 'm', fakeBitmap())
    expect(bestReady(p, 5, 1, 'walking', false, cache)).toEqual({
      nodeId: 'p1:0004',
      idx: 4,
      tier: 'm',
    })

    cache.set('p1:0005', 'm', fakeBitmap())
    expect(bestReady(p, 5, 1, 'walking', false, cache)?.tier).toBe('m')

    cache.set('p1:0005', 'f', fakeBitmap(1920, 1080))
    expect(bestReady(p, 5, 1, 'idle', true, cache)?.tier).toBe('f')
  })
})

describe('Scheduler', () => {
  it('plans lookahead window, cancels stale, and respects max_inflight', () => {
    const p = makePath(30, 1.0)
    const pCache = new Map<string, PathOut>([['p1', p]])
    const plan = planSchedule({
      path: p,
      targetIdx: 5,
      dir: 1,
      moving: true,
      settled: false,
      lookaheadS: 2.5,
      walkSpeedMps: 2.0,
      thumbWindowNodes: 40,
      pathCache: pCache,
    })

    // N = ceil(2.5*2/1) + 2 = 7 ahead + target = 8 items
    expect(plan.items.length).toBe(8)
    expect(plan.items[0].nodeId).toBe('p1:0005')
    expect(plan.items[0].prio).toBe(0)
    expect(plan.items[1].nodeId).toBe('p1:0006')

    const loaded: string[] = []
    const cancelled: string[] = []
    const transport: LoaderTransport = {
      load: (item) => loaded.push(item.key),
      cancel: (key) => cancelled.push(key),
    }
    const cache = new BitmapLRUCache(96, 4)
    const sched = new RequestScheduler(transport, 3)
    sched.update(plan.items, cache)
    expect(loaded).toHaveLength(3)
    expect(sched.inflightCount).toBe(3)

    // Move target far ahead -> old inflight keys cancelled
    const plan2 = planSchedule({
      path: p,
      targetIdx: 20,
      dir: 1,
      moving: true,
      settled: false,
      lookaheadS: 2.5,
      walkSpeedMps: 2.0,
      thumbWindowNodes: 40,
      pathCache: pCache,
    })
    sched.update(plan2.items, cache)
    expect(cancelled.length).toBe(3)
  })
})

describe('BitmapLRUCache', () => {
  it('enforces full_res_cache_count, byte budget, and pinning with bitmap.close()', () => {
    const cache = new BitmapLRUCache(1, 2) // 1 MB budget, max 2 full frames
    const f1 = fakeBitmap(100, 100)
    const f2 = fakeBitmap(100, 100)
    const f3 = fakeBitmap(100, 100)

    cache.set('p1:0001', 'f', f1)
    cache.set('p1:0002', 'f', f2)
    cache.set('p1:0003', 'f', f3)
    expect(cache.has(frameCacheKey('p1:0001', 'f'))).toBe(false)
    expect(f1.close).toHaveBeenCalledTimes(1)

    // Pinning protects entry from byte-budget eviction
    const m1 = fakeBitmap(500, 500) // ~1 MB
    const m2 = fakeBitmap(500, 500) // ~1 MB
    cache.setPinned(new Set([frameCacheKey('p1:0010', 'm')]))
    cache.set('p1:0010', 'm', m1)
    cache.set('p1:0011', 'm', m2)
    expect(cache.has(frameCacheKey('p1:0010', 'm'))).toBe(true)
    expect(cache.has(frameCacheKey('p1:0011', 'm'))).toBe(false)
  })
})

describe('createUrlSyncer', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('throttles history.replaceState calls', () => {
    const replaceSpy = vi.fn()
    vi.stubGlobal('window', { history: { replaceState: replaceSpy } })
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    const sync = createUrlSyncer(1000)
    sync('p1:0001')
    sync('p1:0002') // throttled
    expect(replaceSpy).toHaveBeenCalledTimes(1)

    now = 2100
    sync('p1:0003')
    expect(replaceSpy).toHaveBeenCalledTimes(2)

    sync('p1:0004', true) // forced
    expect(replaceSpy).toHaveBeenCalledTimes(3)
  })
})
