import { describe, expect, it } from 'vitest'
import { diff, heading } from './angles'
import { fromLatLng, toLatLng, unitScale } from './geo'

describe('angles', () => {
  it('computes cardinal headings', () => {
    expect(heading(0, -1)).toBeCloseTo(0)
    expect(heading(1, 0)).toBeCloseTo(90)
    expect(heading(0, 1)).toBeCloseTo(180)
    expect(heading(-1, 0)).toBeCloseTo(270)
  })

  it('computes signed angle diff with wraparound', () => {
    expect(diff(350, 10)).toBeCloseTo(20)
    expect(diff(10, 350)).toBeCloseTo(-20)
    expect(diff(0, 180)).toBeCloseTo(-180)
    expect(diff(90, 180)).toBeCloseTo(90)
  })
})

describe('geo', () => {
  it('converts between pixels and LatLng for untiled and tiled levels', () => {
    const untiled = { tiles: null }
    expect(unitScale(untiled)).toBe(1)
    expect(toLatLng(untiled, 400, 300)).toEqual([-300, 400])
    expect(fromLatLng(untiled, -300, 400)).toEqual([400, 300])

    const tiled = { tiles: { url_template: '/media/tiles/x/{z}/{x}/{y}.webp', max_zoom: 6 } }
    expect(unitScale(tiled)).toBe(64)
    expect(toLatLng(tiled, 640, 320)).toEqual([-5, 10])
    expect(fromLatLng(tiled, -5, 10)).toEqual([640, 320])
  })
})
