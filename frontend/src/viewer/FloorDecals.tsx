import { ChevronUp } from 'lucide-react'
import type { ComputedMove } from '../lib/moves'
import { decalXPercent } from './signLayout'

interface FloorDecalsProps {
  moves: ComputedMove[]
  onTakeMove: (move: ComputedMove) => void
}

export function FloorDecals({ moves, onTakeMove }: FloorDecalsProps) {
  const sceneMoves = moves.filter(
    (m) => m.bucket === 'ahead' || m.bucket === 'left' || m.bucket === 'right',
  )

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {sceneMoves.map((m) => {
        const xPct = decalXPercent(m.rel)
        const isAhead = m.bucket === 'ahead'
        const sizePx = isAhead ? 64 : 48
        const ariaLabel = m.label ? `${m.k}: ${m.label}` : `Move ${m.bucket}`

        return (
          <button
            key={`${m.k}:${m.to}`}
            type="button"
            onClick={() => onTakeMove(m)}
            aria-label={ariaLabel}
            data-testid={`floor-decal-${m.bucket}`}
            style={{
              left: `${xPct}%`,
              top: '72%',
              width: `${sizePx}px`,
              height: `${sizePx}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className="pointer-events-auto ct-focus-ring absolute flex items-center justify-center rounded-full cursor-pointer group"
          >
            <span
              className="ct-floor-decal flex items-center justify-center rounded-full bg-[#8DB7AE]/90 border-2 border-[#26323C] text-[#26323C] transition-transform group-hover:scale-110 group-active:scale-95"
              style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
            >
              <ChevronUp
                style={{ transform: `rotate(${Math.max(-65, Math.min(65, m.rel))}deg)` }}
                className={isAhead ? 'w-9 h-9 stroke-[3]' : 'w-7 h-7 stroke-[3]'}
                aria-hidden="true"
              />
            </span>
          </button>
        )
      })}
    </div>
  )
}
