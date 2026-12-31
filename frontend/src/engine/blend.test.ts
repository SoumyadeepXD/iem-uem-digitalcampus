import { describe, expect, it } from 'vitest'
import { blendParams } from './blend'

describe('blendParams', () => {
  it('computes u, scales, and alphas in forward direction', () => {
    const mid = blendParams(10, 12, 11, 1, 0.08)
    expect(mid.u).toBeCloseTo(0.5)
    expect(mid.fromScale).toBeCloseTo(1.04)
    expect(mid.fromAlpha).toBe(1)
    expect(mid.toScale).toBeCloseTo(0.96)
    expect(mid.toAlpha).toBeCloseTo(0.5)
  })

  it('computes u, scales, and alphas in reverse direction', () => {
    const mid = blendParams(12, 10, 11.5, -1, 0.08)
    expect(mid.u).toBeCloseTo(0.25)
    expect(mid.fromScale).toBeCloseTo(1.02)
    expect(mid.fromAlpha).toBe(1)
    expect(mid.toScale).toBeCloseTo(0.94)
    expect(mid.toAlpha).toBeCloseTo(0.25)
  })

  it('clamps u outside [sFrom, sTo] for both directions and disables zoom when blendZoom=0', () => {
    expect(blendParams(10, 12, 8, 1, 0.08).u).toBe(0)
    expect(blendParams(10, 12, 15, 1, 0.08).u).toBe(1)
    expect(blendParams(12, 10, 14, -1, 0.08).u).toBe(0)
    expect(blendParams(12, 10, 9, -1, 0.08).u).toBe(1)

    const reduced = blendParams(10, 12, 11, 1, 0)
    expect(reduced.fromScale).toBe(1)
    expect(reduced.toScale).toBe(1)
    expect(reduced.toAlpha).toBeCloseTo(0.5)
  })
})
