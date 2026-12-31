export interface BlendResult {
  u: number
  fromScale: number
  fromAlpha: number
  toScale: number
  toAlpha: number
}

export function blendParams(
  sFrom: number,
  sTo: number,
  s: number,
  _dir: 1 | -1,
  blendZoom = 0.08,
): BlendResult {
  const denom = sTo - sFrom
  const raw = Math.abs(denom) < 1e-6 ? 0 : (s - sFrom) / denom
  const u = Math.max(0, Math.min(1, raw))
  return {
    u,
    fromScale: 1 + blendZoom * u,
    fromAlpha: 1,
    toScale: 1 - blendZoom * (1 - u),
    toAlpha: u,
  }
}
