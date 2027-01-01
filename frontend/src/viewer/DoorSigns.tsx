import { ArrowUpDown, DoorOpen, Footprints } from 'lucide-react'
import type { ComputedMove } from '../lib/moves'
import { buildingBandColors } from '../ui/buildingColors'
import { layoutDoorSigns, type DoorSignInput } from './signLayout'

interface DoorSignsProps {
  moves: ComputedMove[]
  onTakeMove: (move: ComputedMove) => void
}

function formatDoorLabel(move: ComputedMove): string {
  const raw = move.label?.trim() || ''
  if (move.k === 'entrance') return raw || 'Enter building'
  if (move.k === 'lift') return raw || 'Take lift'
  if (move.k === 'stairs') return raw || 'Take stairs'
  return raw.replace(/^Toward\s+/i, '') || 'Branch'
}

export function DoorSigns({ moves, onTakeMove }: DoorSignsProps) {
  const sceneMoves = moves.filter(
    (m) =>
      (m.bucket === 'ahead' || m.bucket === 'left' || m.bucket === 'right') &&
      m.k !== 'forward' &&
      (m.label || m.k === 'entrance' || m.k === 'lift' || m.k === 'stairs'),
  )

  if (sceneMoves.length === 0) return null

  const inputs: DoorSignInput[] = sceneMoves.map((m) => {
    const targetPath = m.to.split(':')[0] ?? ''
    const zone = targetPath.split('_')[0] ?? ''
    return {
      id: `${m.k}:${m.to}`,
      rel: m.rel,
      label: formatDoorLabel(m),
      kind: m.k,
      bandColor: m.k === 'entrance' || m.k === 'junction' ? buildingBandColors(zone)[0] : '#8DB7AE',
    }
  })

  const vw = typeof window !== 'undefined' ? window.innerWidth : 390
  const placed = layoutDoorSigns(inputs, vw, 120, 44)
  const moveById = new Map(sceneMoves.map((m) => [`${m.k}:${m.to}`, m]))

  return (
    <div className="pointer-events-none absolute inset-0 z-25 overflow-hidden">
      {placed.map((sign) => {
        const move = moveById.get(sign.id)
        if (!move) return null

        return (
          <button
            key={sign.id}
            type="button"
            onClick={() => onTakeMove(move)}
            aria-label={sign.label}
            data-testid="door-sign"
            style={{
              left: `${sign.xPercent}%`,
              top: `calc(61% - ${sign.offsetYpx}px)`,
              transform: 'translate(-50%, -100%)',
            }}
            className="pointer-events-auto ct-focus-ring ct-ceramic ct-ceramic-interactive absolute flex items-stretch overflow-hidden rounded-[12px] text-[#EEF1F3] min-h-[44px] max-w-[190px] cursor-pointer"
          >
            <span
              className="w-[4px] shrink-0"
              style={{ backgroundColor: sign.bandColor }}
              aria-hidden="true"
            />
            <span className="ct-display font-normal text-[14px] leading-tight px-2.5 py-2 flex items-center gap-1.5 truncate">
              {sign.kind === 'lift' && <ArrowUpDown className="w-3.5 h-3.5 shrink-0 text-[#8DB7AE]" aria-hidden="true" />}
              {sign.kind === 'stairs' && <Footprints className="w-3.5 h-3.5 shrink-0 text-[#8DB7AE]" aria-hidden="true" />}
              {sign.kind === 'entrance' && <DoorOpen className="w-3.5 h-3.5 shrink-0 text-[#8DB7AE]" aria-hidden="true" />}
              <span className="truncate">{sign.label}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
