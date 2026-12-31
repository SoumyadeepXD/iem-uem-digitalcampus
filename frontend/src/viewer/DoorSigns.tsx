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
      bandColor: m.k === 'entrance' || m.k === 'junction' ? buildingBandColors(zone)[0] : '#0FA38F',
    }
  })

  const vw = typeof window !== 'undefined' ? window.innerWidth : 390
  const placed = layoutDoorSigns(inputs, vw, 120, 36)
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
            className="pointer-events-auto ct-focus-ring absolute flex items-stretch overflow-hidden rounded-[6px] bg-[#F6F7F4] text-[#1D2A36] border border-[rgba(29,42,54,0.22)] ct-sign-edge min-h-[34px] max-w-[180px] cursor-pointer hover:bg-white"
          >
            <span
              className="w-[4px] shrink-0"
              style={{ backgroundColor: sign.bandColor }}
              aria-hidden="true"
            />
            <span className="ct-display font-semibold text-[14px] leading-tight px-2.5 py-1.5 flex items-center gap-1.5 truncate">
              {sign.kind === 'lift' && <ArrowUpDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              {sign.kind === 'stairs' && <Footprints className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              {sign.kind === 'entrance' && <DoorOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span className="truncate">{sign.label}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
