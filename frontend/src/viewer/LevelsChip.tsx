import { ArrowUpDown, DoorOpen, Footprints } from 'lucide-react'
import type { ComputedMove } from '../lib/moves'
import { Chip } from '../ui/Chip'

interface LevelsChipProps {
  moves: ComputedMove[]
  onTakeMove: (move: ComputedMove) => void
}

export function LevelsChip({ moves, onTakeMove }: LevelsChipProps) {
  const verticalMoves = moves.filter(
    (m) => m.k === 'lift' || m.k === 'stairs' || m.k === 'entrance',
  )
  if (verticalMoves.length === 0) return null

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
    </div>
  )
}
