/** Heading in [0, 360) clockwise from plan-up (y-down). */
export function heading(dx: number, dy: number): number {
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI
  return (deg + 360) % 360
}

/** Signed angle difference (b - a) in [-180, 180). Positive = right. */
export function diff(a: number, b: number): number {
  return ((b - a + 540) % 360) - 180
}
