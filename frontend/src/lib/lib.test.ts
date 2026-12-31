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

  it.each([
    { label: 'untiled non-square', tiles: null, w: 3000, h: 2000 },
    { label: 'tiled Z=0', tiles: { url_template: '/t/{z}/{x}/{y}.webp', max_zoom: 0 }, w: 256, h: 192 },
    { label: 'tiled Z=3', tiles: { url_template: '/t/{z}/{x}/{y}.webp', max_zoom: 3 }, w: 2000, h: 1200 },
    { label: 'tiled Z=5', tiles: { url_template: '/t/{z}/{x}/{y}.webp', max_zoom: 5 }, w: 8000, h: 4500 },
  ])('round-trips corners and center for $label', ({ tiles, w, h }) => {
    const level = { tiles }
    const scale = tiles ? 2 ** tiles.max_zoom : 1
    expect(unitScale(level)).toBe(scale)

    const points: [number, number][] = [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
      [w / 2, h / 2],
    ]
    for (const [x, y] of points) {
      const [lat, lng] = toLatLng(level, x, y)
      expect(lat).toBeCloseTo(-y / scale, 8)
      expect(lng).toBeCloseTo(x / scale, 8)
      const [rx, ry] = fromLatLng(level, lat, lng)
      expect(rx).toBeCloseTo(x, 8)
      expect(ry).toBeCloseTo(y, 8)
    }
  })
})
