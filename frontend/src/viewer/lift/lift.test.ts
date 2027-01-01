import { describe, expect, it } from 'vitest'
import type { LevelOut, PathOut } from '../../api/client'
import {
  buildLiftTimeline,
  findLiftZoneMoves,
  liftOptions,
  reachableLiftFloors,
} from './liftLogic'

const LEVELS: LevelOut[] = [
  { id: 'block23_g', name: 'B23 G', kind: 'floor', zone: 'block23', floor: 'g', order: 0, plan_w: 100, plan_h: 100, schematic: true },
  { id: 'block23_f1', name: 'B23 F1', kind: 'floor', zone: 'block23', floor: 'f1', order: 1, plan_w: 100, plan_h: 100, schematic: true },
  { id: 'block23_f4', name: 'B23 F4', kind: 'floor', zone: 'block23', floor: 'f4', order: 4, plan_w: 100, plan_h: 100, schematic: true },
  { id: 'block3_f5', name: 'B3 F5', kind: 'floor', zone: 'block3', floor: 'f5', order: 5, plan_w: 100, plan_h: 100, schematic: true },
]

describe('buildLiftTimeline', () => {
  it.each([
    { from: 0, to: 1, crossed: 1 },
    { from: 1, to: 3, crossed: 2 },
    { from: 0, to: 5, crossed: 5 },
  ])('builds <= 3.5s ordered timeline for $crossed floor(s)', ({ from, to, crossed }) => {
    const tl = buildLiftTimeline(from, to, crossed)
    expect(tl.totalMs).toBeLessThanOrEqual(3500)
    expect(tl.closeStart).toBe(0)
    expect(tl.swapAt).toBe(650)
    expect(tl.ticks).toHaveLength(crossed)
    expect(tl.ticks[tl.ticks.length - 1]).toBe(to)
    expect(tl.arriveAt).toBeGreaterThanOrEqual(tl.swapAt)
    expect(tl.openStart).toBe(tl.arriveAt + 150)
    expect(tl.totalMs).toBe(tl.openStart + tl.openMs)
  })
})

describe('liftOptions', () => {
  it('classifies up, down, cross-zone up, and none', () => {
    const none = liftOptions([], LEVELS[0], LEVELS)
    expect(none.mode).toBeNull()
    expect(none.up).toBeNull()
    expect(none.down).toBeNull()

    const crossZone = liftOptions(
      [
        { k: 'lift', to: 'block23_f1_path01:0000', b: 0, label: 'Lift to floor 1', rw: false, rel: 0, bucket: 'ahead' },
        { k: 'lift', to: 'block3_f5_path01:0000', b: 0, label: 'Lift to floor 5 (Block 3)', rw: false, rel: 0, bucket: 'ahead' },
      ],
      LEVELS[2], // block23_f4 (order 4)
      LEVELS,
    )
    expect(crossZone.mode).toBe('lift')
    expect(crossZone.currentNumeral).toBe('4')
    expect(crossZone.up?.destLevel.id).toBe('block3_f5')
    expect(crossZone.down?.destLevel.id).toBe('block23_f1')
  })
})

describe('findLiftZoneMoves', () => {
  const path: PathOut = {
    id: 'block23_g_path01',
    level_id: 'block23_g',
    zone: 'block23',
    floor: 'g',
    label_start: 'Lift lobby',
    label_end: 'Left wing',
    length_m: 10,
    version: 1,
    spacing_m: 1,
    node_count: 7,
    frame_base: '',
    nodes: [
      [0, 0, 0, 0, 0, 0],
      [1, 1, 0, 1, 0, 0],
      [2, 2, 0, 2, 0, 0],
      [3, 3, 0, 3, 0, 0],
      [4, 4, 0, 4, 0, 0],
      [5, 5, 0, 5, 0, 0],
    ],
    moves: {
      '0': [{ k: 'lift', to: 'block23_f1_path01:0000', b: 0, label: 'Lift to floor 1', rw: false }],
    },
  }

  it('returns lift moves within 3 m and empty at 5 m', () => {
    expect(findLiftZoneMoves(path, 0, 3.0)).toHaveLength(1)
    expect(findLiftZoneMoves(path, 3, 3.0)).toHaveLength(1)
    expect(findLiftZoneMoves(path, 5, 3.0)).toHaveLength(0)
  })
})

describe('reachableLiftFloors', () => {
  it('discovers all floors via breadth-first search over lift links', () => {
    const pG: PathOut = {
      id: 'block23_g_path01', level_id: 'block23_g', zone: 'block23', floor: 'g',
      label_start: '', label_end: '', length_m: 5, version: 1, spacing_m: 1, node_count: 1, frame_base: '',
      nodes: [[0, 0, 0, 0, 0, 0]],
      moves: { '0': [{ k: 'lift', to: 'block23_f1_path01:0000', b: 0, label: 'Lift to floor 1', rw: false }] },
    }
    const p1: PathOut = {
      id: 'block23_f1_path01', level_id: 'block23_f1', zone: 'block23', floor: 'f1',
      label_start: '', label_end: '', length_m: 5, version: 1, spacing_m: 1, node_count: 1, frame_base: '',
      nodes: [[0, 0, 0, 0, 0, 0]],
      moves: { '0': [{ k: 'lift', to: 'block23_f4_path01:0000', b: 0, label: 'Lift to floor 4', rw: false }] },
    }
    const p4: PathOut = {
      id: 'block23_f4_path01', level_id: 'block23_f4', zone: 'block23', floor: 'f4',
      label_start: '', label_end: '', length_m: 5, version: 1, spacing_m: 1, node_count: 1, frame_base: '',
      nodes: [[0, 0, 0, 0, 0, 0]],
      moves: {},
    }
    const cache = new Map<string, PathOut>([
      [pG.id, pG],
      [p1.id, p1],
      [p4.id, p4],
    ])
    const res = reachableLiftFloors('block23_g_path01', 'block23_g', cache, LEVELS)
    expect(res.map((r) => r.level.id)).toEqual(['block23_f1', 'block23_f4'])
    expect(res[1].floorsCrossed).toBe(4)
  })
})

describe('findLiftZoneMoves through lobby groups', () => {
  it('finds lift move across junction links (0.5m per junction) within lift_zone_m', () => {
    const p01: PathOut = {
      id: 'block23_g_path01', level_id: 'block23_g', zone: 'block23', floor: 'g',
      label_start: 'Lift lobby', label_end: 'Left wing', length_m: 10, version: 1, spacing_m: 1, node_count: 4, frame_base: '',
      nodes: [
        [0, 0, 0, 0, 0, 0],
        [1, 0, 0, 1, 0, 0],
        [2, 0, 0, 2, 0, 0],
        [3, 0, 0, 3, 0, 0],
      ],
      moves: {
        '0': [
          { k: 'junction', to: 'block23_g_path12:0000', b: 90, label: 'Toward Right wing, corridor 2', rw: false },
          { k: 'lift', to: 'block23_f1_path01:0000', b: 0, label: 'Lift to floor 1', rw: false },
        ],
      },
    }
    const p12: PathOut = {
      id: 'block23_g_path12', level_id: 'block23_g', zone: 'block23', floor: 'g',
      label_start: 'Lift lobby', label_end: 'Right wing, corridor 2', length_m: 10, version: 1, spacing_m: 1, node_count: 4, frame_base: '',
      nodes: [
        [0, 0, 0, 0, 0, 0],
        [1, 0, 0, 1, 0, 0],
        [2, 0, 0, 2, 0, 0],
        [3, 0, 0, 3, 0, 0],
      ],
      moves: {
        '0': [
          { k: 'junction', to: 'block23_g_path01:0000', b: 270, label: 'Toward Left wing', rw: false },
          { k: 'junction', to: 'block23_g_path11:0000', b: 90, label: 'Toward Right wing', rw: false },
        ],
      },
    }
    const p11: PathOut = {
      id: 'block23_g_path11', level_id: 'block23_g', zone: 'block23', floor: 'g',
      label_start: 'Lift lobby', label_end: 'Right wing', length_m: 10, version: 1, spacing_m: 1, node_count: 4, frame_base: '',
      nodes: [
        [0, 0, 0, 0, 0, 0],
        [1, 0, 0, 1, 0, 0],
        [2, 0, 0, 2, 0, 0],
        [3, 0, 0, 3, 0, 0],
      ],
      moves: {
        '0': [
          { k: 'junction', to: 'block23_g_path12:0000', b: 270, label: 'Toward Right wing, corridor 2', rw: false },
        ],
      },
    }
    const cache = new Map<string, PathOut>([
      [p01.id, p01],
      [p12.id, p12],
      [p11.id, p11],
    ])

    // p11:0000 -> p12:0000 (0.5m) -> p01:0000 (0.5m) = 1.0m <= 3.0m
    expect(findLiftZoneMoves(p11, 0, 3.0, cache).map((m) => m.to)).toEqual(['block23_f1_path01:0000'])
    // p11:0002 -> p11:0000 (2.0m) -> p12:0000 (0.5m) -> p01:0000 (0.5m) = 3.0m <= 3.0m
    expect(findLiftZoneMoves(p11, 2, 3.0, cache).map((m) => m.to)).toEqual(['block23_f1_path01:0000'])
    // p11:0003 -> 4.0m > 3.0m
    expect(findLiftZoneMoves(p11, 3, 3.0, cache)).toEqual([])
  })
})
