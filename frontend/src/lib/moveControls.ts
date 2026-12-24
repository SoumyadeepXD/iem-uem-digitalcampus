import type { ComputedMove } from './moves'

const LEVEL_MOVE_KINDS = new Set(['entrance', 'stairs', 'lift'])

export function pickArrowMoves(moves: ComputedMove[]): ComputedMove[] {
  return moves.filter(
    (m) => m.bucket !== 'behind' && !LEVEL_MOVE_KINDS.has(m.k),
  )
}

export function pickBehindMoves(moves: ComputedMove[]): ComputedMove[] {
  return moves.filter((m) => m.bucket === 'behind' && !LEVEL_MOVE_KINDS.has(m.k))
}

export function pickLevelMoves(moves: ComputedMove[]): ComputedMove[] {
  return moves.filter((m) => LEVEL_MOVE_KINDS.has(m.k))
}

export function pickForwardMove(moves: ComputedMove[]): ComputedMove | undefined {
  return (
    moves.find((m) => m.k === 'forward') ??
    moves.find((m) => m.bucket === 'ahead' && !LEVEL_MOVE_KINDS.has(m.k))
  )
}

export function pickBackMove(moves: ComputedMove[]): ComputedMove | undefined {
  return moves.find((m) => m.k === 'back')
}

export function pickTurnMove(moves: ComputedMove[]): ComputedMove | undefined {
  return moves.find((m) => m.k === 'turn')
}

export function pickSideMove(
  moves: ComputedMove[],
  side: 'left' | 'right',
): ComputedMove | undefined {
  const targetAngle = side === 'right' ? 90 : -90
  const candidates = moves.filter(
    (m) => m.bucket === side && !LEVEL_MOVE_KINDS.has(m.k),
  )
  if (candidates.length === 0) return undefined
  return candidates.reduce((best, cur) =>
    Math.abs(cur.rel - targetAngle) < Math.abs(best.rel - targetAngle) ? cur : best,
  )
}
