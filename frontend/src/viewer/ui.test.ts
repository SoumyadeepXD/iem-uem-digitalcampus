import { describe, expect, it } from 'vitest'
import { buildFloorPlate } from '../ui/buildingColors'
import { decalXPercent, layoutDoorSigns } from './signLayout'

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
        { id: 'b', rel: 5, label: '4.5 Computer Lab', kind: 'junction', bandColor: '#E4572E' },
        { id: 'a', rel: -5, label: 'Left wing', kind: 'junction', bandColor: '#2F6FED' },
        { id: 'c', rel: 85, label: 'Stairs to floor 3', kind: 'stairs', bandColor: '#0FA38F' },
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
    expect(near.bandColors).toEqual(['#E4572E', '#F2A71B'])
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
