import { describe, expect, it } from 'vitest'
import { computeLevelProgress, sortNeedsGeometry } from './geometryQueue'
import { snapToCorridor } from './roomSnap'

describe('snapToCorridor', () => {
  const corridors = [
    { id: 'block23_f4_path01', polyline: [[0, 100], [1000, 100]] },
    { id: 'block23_f4_path11', polyline: [[0, 500], [1000, 500]] },
  ]

  it('snaps within 2 m and picks the nearest corridor', () => {
    // m_per_px = 0.1 -> 2 m = 20 px; y=115 is 1.5 m from path01
    const res = snapToCorridor([250, 115], corridors, 0.1, 2.0)
    expect(res).not.toBeNull()
    expect(res!.corridorId).toBe('block23_f4_path01')
    expect(res!.xy).toEqual([250, 100])
    expect(res!.sMeters).toBeCloseTo(25.0)
    expect(res!.distMeters).toBeCloseTo(1.5)
  })

  it('refuses points beyond maxMeters (2 m)', () => {
    // y=125 is 2.5 m from path01
    expect(snapToCorridor([250, 125], corridors, 0.1, 2.0)).toBeNull()
  })

  it('returns null when m_per_px is null or non-positive', () => {
    expect(snapToCorridor([250, 105], corridors, null, 2.0)).toBeNull()
    expect(snapToCorridor([250, 105], corridors, 0, 2.0)).toBeNull()
  })
})

describe('geometryQueue', () => {
  it('orders corridors before rooms and computes per-level progress', () => {
    const paths = [
      { id: 'b_f1_path21', level_id: 'b_f1', polyline: [], status: 'draft', params: { needs_geometry: true } },
      { id: 'b_f1_path02', level_id: 'b_f1', polyline: [], status: 'draft', params: { needs_geometry: true } },
      { id: 'b_f1_path01', level_id: 'b_f1', polyline: [[0, 0], [100, 0]], status: 'published', params: { needs_geometry: false } },
      { id: 'b_f1_path22', level_id: 'b_f1', polyline: [[10, 0], [10, 20]], status: 'draft', params: { needs_geometry: false } },
    ]
    const ordered = sortNeedsGeometry(paths)
    expect(ordered.map((p) => p.id)).toEqual(['b_f1_path02', 'b_f1_path21'])

    const stats = computeLevelProgress(paths)
    expect(stats).toEqual({ total: 4, remaining: 2, done: 2, published: 1 })
  })
})
