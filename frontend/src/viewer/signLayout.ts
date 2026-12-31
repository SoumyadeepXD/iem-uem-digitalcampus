export function decalXPercent(relDeg: number): number {
  const clamped = Math.max(-90, Math.min(90, relDeg))
  return 50 + (clamped / 90) * 40
}

export interface DoorSignInput {
  id: string
  rel: number
  label: string
  kind: string
  bandColor: string
}

export interface DoorSignPlaced extends DoorSignInput {
  xPercent: number
  stackRow: number
  offsetYpx: number
}

export function layoutDoorSigns(
  items: DoorSignInput[],
  viewportWidthPx = 390,
  minSpacingPx = 120,
  rowStepPx = 36,
): DoorSignPlaced[] {
  const sorted = [...items].sort((a, b) => a.rel - b.rel)
  const placed: DoorSignPlaced[] = []

  for (const item of sorted) {
    const xPercent = decalXPercent(item.rel)
    const xPx = (xPercent / 100) * viewportWidthPx
    let stackRow = 0
    while (
      placed.some(
        (prev) =>
          prev.stackRow === stackRow &&
          Math.abs((prev.xPercent / 100) * viewportWidthPx - xPx) < minSpacingPx,
      )
    ) {
      stackRow += 1
    }
    placed.push({
      ...item,
      xPercent,
      stackRow,
      offsetYpx: stackRow * rowStepPx,
    })
  }

  return placed
}
