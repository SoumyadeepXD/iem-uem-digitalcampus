import { describe, expect, it } from 'vitest'
import type { PathOut } from '../api/client'
import { ImageLRUCache, planPrefetch } from './prefetch'

function makePath(id: string, nodeCount: number, moves: PathOut['moves'] = {}): PathOut {
  return {
    id,
    level_id: 'blockA_g',
    zone: 'blockA',
    floor: 'g',
    label_start: 'A',
    label_end: 'B',
    length_m: nodeCount * 0.6,
    version: 1,
    spacing_m: 0.6,
    node_count: nodeCount,
    frame_base: `/media/frames/${id}/v1/`,
    nodes: Array.from({ length: nodeCount }, (_, i) => [i, i * 10, 100, i * 0.6, 90, 0]),
    twin_of: null,
    moves,
  }
}

describe('planPrefetch', () => {
  it('queues ahead frames along lastDir, explicit move targets + next 2, and nearby thumbs', () => {
    const p1 = makePath('p1', 25, {
      '10': [{ k: 'junction', to: 'p2:0000', b: 0, label: 'Turn', rw: false }],
    })
    const p2 = makePath('p2', 10)
    const cache = new Map<string, PathOut>([
      ['p1', p1],
      ['p2', p2],
    ])

    const plan = planPrefetch(10, 1, p1, cache, 5)
    expect(plan.pathIdsToFetch).toEqual([])
    expect(plan.frameUrls).toEqual([
      '/media/frames/p1/v1/0011.webp',
      '/media/frames/p1/v1/0012.webp',
      '/media/frames/p1/v1/0013.webp',
      '/media/frames/p1/v1/0014.webp',
      '/media/frames/p1/v1/0015.webp',
      '/media/frames/p2/v1/0000.webp',
      '/media/frames/p2/v1/0001.webp',
      '/media/frames/p2/v1/0002.webp',
    ])
    // Thumbs should include 0..9 and 16..20 (excluding 10 and 11..15)
    expect(plan.thumbUrls).toContain('/media/frames/p1/v1/0000_t.webp')
    expect(plan.thumbUrls).toContain('/media/frames/p1/v1/0016_t.webp')
    expect(plan.thumbUrls).not.toContain('/media/frames/p1/v1/0010_t.webp')
    expect(plan.thumbUrls).not.toContain('/media/frames/p1/v1/0011_t.webp')
  })

  it('requests pathIdsToFetch when explicit move target path is not cached', () => {
    const p1 = makePath('p1', 10, {
      '5': [{ k: 'entrance', to: 'p_uncached:0000', b: 90, label: 'Enter', rw: false }],
    })
    const cache = new Map<string, PathOut>([['p1', p1]])

    const plan = planPrefetch(5, -1, p1, cache, 3)
    expect(plan.pathIdsToFetch).toEqual(['p_uncached'])
    expect(plan.frameUrls).toEqual([
      '/media/frames/p1/v1/0004.webp',
      '/media/frames/p1/v1/0003.webp',
      '/media/frames/p1/v1/0002.webp',
    ])
  })

  it('ImageLRUCache evicts oldest entries beyond maxSize', () => {
    const lru = new ImageLRUCache(2)
    const fakeImg = {} as HTMLImageElement
    lru.set('a', fakeImg)
    lru.set('b', fakeImg)
    lru.get('a') // refresh 'a'
    lru.set('c', fakeImg) // evicts 'b'
    expect(lru.has('a')).toBe(true)
    expect(lru.has('b')).toBe(false)
    expect(lru.has('c')).toBe(true)
  })
})
