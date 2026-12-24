import { describe, expect, it } from 'vitest'
import type { PathOut } from '../api/client'
import { bucketForRel, getMoves } from './moves'

function makePath(overrides: Partial<PathOut> = {}): PathOut {
  return {
    id: 'blockA_g_path01',
    level_id: 'blockA_g',
    zone: 'blockA',
    floor: 'g',
    label_start: 'Entrance',
    label_end: 'East Wing',
    length_m: 1.8,
    version: 1,
    spacing_m: 0.6,
    node_count: 4,
    frame_base: '/media/frames/blockA_g_path01/v1/',
    nodes: [
      [0, 100, 400, 0.0, 90, 0],
      [1, 112, 400, 0.6, 90, 0],
      [2, 124, 400, 1.2, 90, 0],
      [3, 136, 400, 1.8, 90, 0],
    ],
    twin_of: null,
    moves: {},
    ...overrides,
  }
}

describe('getMoves', () => {
  it('adds forward and rw back on non-twin path', () => {
    const path = makePath({ twin_of: null })
    const moves = getMoves(path, 1)
    const fwd = moves.find((m) => m.k === 'forward')
    const back = moves.find((m) => m.k === 'back')
    expect(fwd?.to).toBe('blockA_g_path01:0002')
    expect(fwd?.bucket).toBe('ahead')
    expect(fwd?.rw).toBe(false)
    expect(back?.to).toBe('blockA_g_path01:0000')
    expect(back?.bucket).toBe('behind')
    expect(back?.rw).toBe(true)
  })

  it('omits implicit rw back when twin_of is set and uses explicit twin moves', () => {
    const path = makePath({
      twin_of: 'blockA_g_path01_rev',
      moves: {
        '1': [
          { k: 'turn', to: 'blockA_g_path01_rev:0002', b: 270, label: 'Turn around', rw: false },
          { k: 'back', to: 'blockA_g_path01_rev:0003', b: 270, label: 'Step back', rw: false },
        ],
      },
    })
    const moves = getMoves(path, 1)
    expect(moves.some((m) => m.rw)).toBe(false)
    expect(moves.find((m) => m.k === 'turn')?.bucket).toBe('behind')
    expect(moves.find((m) => m.k === 'back')?.to).toBe('blockA_g_path01_rev:0003')
  })

  it('deduplicates same target preferring non-rw', () => {
    const path = makePath({
      twin_of: null,
      moves: {
        '1': [
          { k: 'junction', to: 'blockA_g_path01:0000', b: 270, label: 'Explicit non-rw', rw: false },
        ],
      },
    })
    const moves = getMoves(path, 1)
    const matching = moves.filter((m) => m.to === 'blockA_g_path01:0000')
    expect(matching).toHaveLength(1)
    expect(matching[0].rw).toBe(false)
    expect(matching[0].k).toBe('junction')
  })

  it('buckets rel angles including wraparound', () => {
    expect(bucketForRel(0)).toBe('ahead')
    expect(bucketForRel(35)).toBe('ahead')
    expect(bucketForRel(-35)).toBe('ahead')
    expect(bucketForRel(90)).toBe('right')
    expect(bucketForRel(145)).toBe('right')
    expect(bucketForRel(-90)).toBe('left')
    expect(bucketForRel(-145)).toBe('left')
    expect(bucketForRel(180)).toBe('behind')
    expect(bucketForRel(-180)).toBe('behind')

    // Wraparound: heading 350, move bearing 10 => rel = +20 => ahead
    const path = makePath({
      nodes: [
        [0, 100, 400, 0, 350, 0],
        [1, 100, 388, 0.6, 350, 0],
      ],
      node_count: 2,
      moves: {
        '0': [{ k: 'junction', to: 'other:0000', b: 10, label: 'Slight right', rw: false }],
      },
    })
    const j = getMoves(path, 0).find((m) => m.to === 'other:0000')
    expect(j?.rel).toBeCloseTo(20)
    expect(j?.bucket).toBe('ahead')
  })
})
