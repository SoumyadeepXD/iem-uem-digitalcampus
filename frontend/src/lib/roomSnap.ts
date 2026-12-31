export interface CorridorCandidate {
  id: string
  polyline: number[][]
}

export interface SnapResult {
  corridorId: string
  sMeters: number
  xy: [number, number]
  distMeters: number
}

export function snapToCorridor(
  point: [number, number],
  corridors: CorridorCandidate[],
  mPerPx: number | null | undefined,
  maxMeters = 2.0,
): SnapResult | null {
  if (mPerPx == null || mPerPx <= 0) return null

  const [px, py] = point
  let best: { corridorId: string; sMeters: number; xy: [number, number]; distPx: number } | null =
    null

  for (const c of corridors) {
    if (c.polyline.length < 2) continue
    let accM = 0
    for (let i = 1; i < c.polyline.length; i++) {
      const ax = c.polyline[i - 1][0]
      const ay = c.polyline[i - 1][1]
      const bx = c.polyline[i][0]
      const by = c.polyline[i][1]
      const dx = bx - ax
      const dy = by - ay
      const len2 = dx * dx + dy * dy
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
      const sx = ax + t * dx
      const sy = ay + t * dy
      const distPx = Math.hypot(px - sx, py - sy)
      const segM = Math.hypot(dx, dy) * mPerPx
      const sMeters = accM + t * segM
      if (!best || distPx < best.distPx) {
        best = {
          corridorId: c.id,
          sMeters: Math.round(sMeters * 100) / 100,
          xy: [Math.round(sx * 10) / 10, Math.round(sy * 10) / 10],
          distPx,
        }
      }
      accM += segM
    }
  }

  if (!best) return null
  const distMeters = best.distPx * mPerPx
  if (distMeters > maxMeters) return null

  return {
    corridorId: best.corridorId,
    sMeters: best.sMeters,
    xy: best.xy,
    distMeters,
  }
}
