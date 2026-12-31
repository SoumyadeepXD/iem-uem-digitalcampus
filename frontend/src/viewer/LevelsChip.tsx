import { ArrowUpDown, DoorOpen, Footprints } from 'lucide-react'
import type { LevelOut } from '../api/client'
import type { ComputedMove } from '../lib/moves'
import { Chip } from '../ui/Chip'
import { formatFloorNumeral } from '../ui/buildingColors'

export interface FallbackFloorTarget {
  level: LevelOut
  direction: 'up' | 'down'
  label: string
}

export function getEndFallbackFloors(
  currentLevel: LevelOut | undefined,
  allLevels: LevelOut[],
  isAtEnd: boolean,
  hasVerticalMove: boolean,
): FallbackFloorTarget[] {
  if (!isAtEnd || hasVerticalMove || !currentLevel || currentLevel.kind !== 'floor') {
    return []
  }

  const sameGroup = (l: LevelOut) => {
    if (l.kind !== 'floor' || l.id === currentLevel.id) return false
    if (l.zone === currentLevel.zone) return true
    const pair = new Set([l.zone, currentLevel.zone])
    return pair.has('block23') && pair.has('block3')
  }

  const candidates = allLevels.filter(sameGroup).sort((a, b) => a.order - b.order)
  const up = candidates.find((l) => l.order > currentLevel.order)
  const down = [...candidates].reverse().find((l) => l.order < currentLevel.order)

  const out: FallbackFloorTarget[] = []
  if (up) {
    const fl = formatFloorNumeral(up.floor, up.zone)
    out.push({
      level: up,
      direction: 'up',
      label: `Stairs / Lift to ${fl.numeral === 'Out' ? 'Grounds' : `Floor ${fl.numeral}`}`,
    })
  }
  if (down) {
    const fl = formatFloorNumeral(down.floor, down.zone)
    out.push({
      level: down,
      direction: 'down',
      label: `Stairs / Lift to ${fl.numeral === 'Out' ? 'Grounds' : `Floor ${fl.numeral}`}`,
    })
  }
  return out
}

interface LevelsChipProps {
  moves: ComputedMove[]
  currentLevel?: LevelOut
  allLevels?: LevelOut[]
  isAtEnd?: boolean
  onTakeMove: (move: ComputedMove) => void
  onGoToLevel?: (level: LevelOut) => void
}

export function LevelsChip({
  moves,
  currentLevel,
  allLevels = [],
  isAtEnd = false,
  onTakeMove,
  onGoToLevel,
}: LevelsChipProps) {
  const verticalMoves = moves.filter(
    (m) => m.k === 'lift' || m.k === 'stairs' || m.k === 'entrance',
  )
  const hasStairsOrLift = moves.some((m) => m.k === 'lift' || m.k === 'stairs')
  const fallbacks = onGoToLevel
    ? getEndFallbackFloors(currentLevel, allLevels, isAtEnd, hasStairsOrLift)
    : []

  if (verticalMoves.length === 0 && fallbacks.length === 0) return null

  return (
    <div
      className="flex flex-wrap justify-end gap-2"
      aria-label="Level and entrance shortcuts"
      data-testid="levels-chip-row"
    >
      {verticalMoves.map((m) => (
        <Chip
          key={`${m.k}:${m.to}`}
          bandColor="#0FA38F"
          onClick={() => onTakeMove(m)}
        >
          {m.k === 'lift' && <ArrowUpDown className="w-4 h-4 shrink-0" aria-hidden="true" />}
          {m.k === 'stairs' && <Footprints className="w-4 h-4 shrink-0" aria-hidden="true" />}
          {m.k === 'entrance' && <DoorOpen className="w-4 h-4 shrink-0" aria-hidden="true" />}
          <span>{m.label || m.k}</span>
        </Chip>
      ))}
      {fallbacks.map((fb) => (
        <Chip
          key={`end-${fb.level.id}`}
          bandColor="#0FA38F"
          data-testid={`end-stairs-lift-${fb.direction}`}
          onClick={() => onGoToLevel?.(fb.level)}
        >
          <ArrowUpDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          <Footprints className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{fb.label}</span>
        </Chip>
      ))}
    </div>
  )
}
