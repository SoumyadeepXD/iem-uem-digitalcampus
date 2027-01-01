import { describe, expect, it } from 'vitest'
import { buildFloorPlate } from '../ui/buildingColors'
import { getEndFallbackFloors, hasSiblingLobbyJunction, mergeVerticalMoves } from './LevelsChip'
import { decalXPercent, layoutDoorSigns } from './signLayout'
import { findRoomExitTarget, isRoomPath } from './roomExit'

describe('decalXPercent', () => {
  it('maps rel angles [-90, 90] to [10%, 90%] and clamps extremes', () => {
    expect(decalXPercent(0)).toBeCloseTo(50)
    expect(decalXPercent(-90)).toBeCloseTo(10)
    expect(decalXPercent(90)).toBeCloseTo(90)
    expect(decalXPercent(45)).toBeCloseTo(70)
    expect(decalXPercent(-150)).toBeCloseTo(10)
    expect(decalXPercent(150)).toBeCloseTo(90)
  })
})

describe('layoutDoorSigns', () => {
  it('sorts by rel and stacks signs closer than 120 px horizontally', () => {
    const placed = layoutDoorSigns(
      [
        { id: 'b', rel: 5, label: '4.5 Computer Lab', kind: 'junction', bandColor: '#C4917C' },
        { id: 'a', rel: -5, label: 'Left wing', kind: 'junction', bandColor: '#7E9FC4' },
        { id: 'c', rel: 85, label: 'Stairs to floor 3', kind: 'stairs', bandColor: '#8DB7AE' },
      ],
      390,
      120,
      36,
    )

    expect(placed.map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(placed[0].stackRow).toBe(0)
    expect(placed[0].offsetYpx).toBe(0)
    expect(placed[1].stackRow).toBe(1)
    expect(placed[1].offsetYpx).toBe(36)
    expect(placed[2].stackRow).toBe(0)
    expect(placed[2].offsetYpx).toBe(0)
  })
})

describe('buildFloorPlate', () => {
  it('builds split B2/B3 band for block23 and swaps line2 for nearby place', () => {
    const near = buildFloorPlate({
      zone: 'block23',
      floor: 'f4',
      labelEnd: 'Wing end',
      nearestPlaceName: '4.5 Computer Lab',
      nearestPlaceDistM: 4.2,
      nearestPlaceMaxM: 10,
    })
    expect(near.numeral).toBe('4')
    expect(near.subLabel).toBe('Floor')
    expect(near.bandColors).toEqual(['#C4917C', '#A3B18F'])
    expect(near.line1).toBe('B2 and B3')
    expect(near.line2).toBe('4.5 Computer Lab')

    const far = buildFloorPlate({
      zone: 'block23',
      floor: 'f4',
      labelEnd: 'Wing end',
      nearestPlaceName: '4.5 Computer Lab',
      nearestPlaceDistM: 18.0,
      nearestPlaceMaxM: 10,
    })
    expect(far.line2).toBe('Toward Wing end')
  })
})

describe('getEndFallbackFloors', () => {
  it('returns adjacent up/down stairs/lift targets only on 01/11 paths without explicit pair links', () => {
    const levels = [
      { id: 'block23_f3', name: 'B23 F3', kind: 'floor' as const, zone: 'block23', floor: 'f3', order: 3, plan_w: 100, plan_h: 100, schematic: true },
      { id: 'block23_f4', name: 'B23 F4', kind: 'floor' as const, zone: 'block23', floor: 'f4', order: 4, plan_w: 100, plan_h: 100, schematic: true },
      { id: 'block3_f5', name: 'B3 F5', kind: 'floor' as const, zone: 'block3', floor: 'f5', order: 5, plan_w: 100, plan_h: 100, schematic: true },
    ]
    const atEnd = getEndFallbackFloors('block23_f4_path11', levels[1], levels, true, false)
    expect(atEnd.map((t) => t.level.id)).toEqual(['block3_f5', 'block23_f3'])
    expect(atEnd[0].label).toBe('Stairs / Lift to Floor 5')
    expect(atEnd[1].label).toBe('Stairs / Lift to Floor 3')

    // Disappears for a floor pair once an explicit link exists
    const withExplicit = getEndFallbackFloors(
      'block23_f4_path11',
      levels[1],
      levels,
      true,
      false,
      new Set(['block23_f3']),
    )
    expect(withExplicit.map((t) => t.level.id)).toEqual(['block3_f5'])

    // Never on room paths or other path numbers
    expect(getEndFallbackFloors('block23_f4_path21', levels[1], levels, true, false)).toEqual([])
    expect(getEndFallbackFloors('block23_f4_path02', levels[1], levels, true, false)).toEqual([])
    expect(getEndFallbackFloors('block23_f4_path11', levels[1], levels, false, false)).toEqual([])
    expect(getEndFallbackFloors('block23_f4_path11', levels[1], levels, true, true)).toEqual([])

    expect(
      hasSiblingLobbyJunction({
        id: 'block23_g_path11',
        level_id: 'block23_g',
        zone: 'block23',
        floor: 'g',
        label_start: '',
        label_end: '',
        length_m: 10,
        version: 1,
        spacing_m: 1,
        node_count: 10,
        frame_base: '',
        nodes: [],
        moves: { '0': [{ k: 'junction', to: 'block23_g_path01:0000', b: 0, label: 'Toward Lift', rw: false }] },
      }),
    ).toBe(true)

    const merged = mergeVerticalMoves([
      { k: 'stairs', to: 'block23_f1_path01:0000', b: 270, label: 'Lift/Stairs to Floor 1', rw: false, rel: 0, bucket: 'ahead' },
      { k: 'lift', to: 'block23_f1_path01:0000', b: 270, label: 'Lift to Floor 1', rw: false, rel: 0, bucket: 'ahead' },
    ])
    expect(merged).toHaveLength(1)
    expect(merged[0].label).toBe('Lift or stairs to floor 1')
  })
})

describe('room exit helpers', () => {
  it('identifies room paths (>= 21) and finds corridor exit target', () => {
    expect(isRoomPath('block23_f4_path21')).toBe(true)
    expect(isRoomPath('block23_g_path24')).toBe(true)
    expect(isRoomPath('block23_g_path01')).toBe(false)
    expect(isRoomPath('block23_f4_path11_rev')).toBe(false)

    expect(
      findRoomExitTarget({
        id: 'block23_f4_path21',
        level_id: 'block23_f4',
        zone: 'block23',
        floor: 'f4',
        label_start: 'Door',
        label_end: 'Lab',
        length_m: 6,
        version: 1,
        spacing_m: 0.6,
        node_count: 1,
        frame_base: '',
        nodes: [[0, 0, 0, 0, 0, 0]],
        moves: {
          '0': [{ k: 'junction', to: 'block23_f4_path11:0012', b: 90, label: 'Corridor', rw: false }],
        },
      }),
    ).toBe('block23_f4_path11:0012')

    expect(
      findRoomExitTarget({
        id: 'block23_f4_path21',
        level_id: 'block23_f4',
        zone: 'block23',
        floor: 'f4',
        label_start: 'Door',
        label_end: 'Lab',
        length_m: 6,
        version: 1,
        spacing_m: 0.6,
        node_count: 1,
        frame_base: '',
        nodes: [[0, 0, 0, 0, 0, 0]],
        moves: {},
      }),
    ).toBeNull()
  })
})
