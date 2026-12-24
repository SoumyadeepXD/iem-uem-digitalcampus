import { describe, expect, it } from 'vitest'
import type { RouteResponse } from '../api/client'
import { autoWalkIntervalMs, expandRouteNodes } from './routeWalk'

describe('routeWalk', () => {
  it('expands forward and reverse segments into node ids', () => {
    const route: RouteResponse = {
      distance_m: 10,
      est_seconds: 7.7,
      segments: [
        { path_id: 'p1', from_idx: 0, to_idx: 2, step: 1, length_m: 1.2 },
        { path_id: 'p2', from_idx: 5, to_idx: 3, step: -1, length_m: 1.2 },
      ],
      transitions: [{ after_segment: 0, kind: 'junction', from_node: 'p1:0002', to_node: 'p2:0005' }],
      instructions: [],
    }
    expect(expandRouteNodes(route)).toEqual([
      'p1:0000',
      'p1:0001',
      'p1:0002',
      'p2:0005',
      'p2:0004',
      'p2:0003',
    ])
  })

  it('computes interval clamped to minIntervalMs', () => {
    expect(autoWalkIntervalMs(0.6, 2.0, 150)).toBe(300)
    expect(autoWalkIntervalMs(0.1, 2.0, 150)).toBe(150)
    expect(autoWalkIntervalMs(1.2, 2.0, 150)).toBe(600)
  })
})
