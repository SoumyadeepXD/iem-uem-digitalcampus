import { ChevronDown, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import { Plate } from '../../ui/Plate'
import {
  floorLabelShort,
  type LiftOptionsResult,
  type ReachableFloor,
  type VerticalDirectionOption,
} from './liftLogic'

interface LiftCallPlateProps {
  options: LiftOptionsResult
  reachableFloors: ReachableFloor[]
  busy: boolean
  onCall: (opt: VerticalDirectionOption) => void
  onPickReachable: (floor: ReachableFloor) => void
}

export function LiftCallPlate({
  options,
  reachableFloors,
  busy,
  onCall,
  onPickReachable,
}: LiftCallPlateProps) {
  const [allOpen, setAllOpen] = useState(false)

  if (!options.mode) return null

  const isLift = options.mode === 'lift'
  const kindWord = isLift ? 'Lift' : 'Stairs'

  return (
    <div className="relative flex flex-col items-end gap-2" data-testid="lift-call-plate">
      {allOpen && isLift && reachableFloors.length > 0 && (
        <Plate
          variant="dark"
          data-testid="all-floors-list"
          className="p-2 min-w-[180px] max-h-[240px] overflow-y-auto divide-y divide-[rgba(246,247,244,0.12)]"
        >
          {reachableFloors.map((rf) => (
            <button
              key={rf.level.id}
              type="button"
              disabled={busy}
              onClick={() => {
                setAllOpen(false)
                onPickReachable(rf)
              }}
              className="ct-focus-ring ct-target w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 text-[14px] text-[#EEF1F3] hover:bg-white/10 rounded-[12px] cursor-pointer"
            >
              <span className="ct-display font-normal">{floorLabelShort(rf.level)}</span>
              <span className="ct-tabular text-[12px] text-[#C9D1D8]">
                {rf.floorsCrossed} {rf.floorsCrossed === 1 ? 'floor' : 'floors'}
              </span>
            </button>
          ))}
        </Plate>
      )}

      <Plate variant="dark" className="px-3.5 py-2.5 flex flex-col items-center gap-2">
        <div className="flex items-center gap-3">
          {/* Up button */}
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              disabled={!options.up || busy}
              onClick={() => options.up && onCall(options.up)}
              aria-label={
                options.up
                  ? `${kindWord} up to ${options.up.label.toLowerCase()}`
                  : `${kindWord} up unavailable`
              }
              data-testid="lift-call-up"
              className={`ct-focus-ring w-[56px] h-[56px] min-w-[var(--ct-target-min)] min-h-[var(--ct-target-min)] rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                options.up
                  ? 'bg-[#26323C] text-[#EEF1F3] border-[#8DB7AE] ring-2 ring-[#8DB7AE] hover:brightness-105'
                  : 'bg-[#26323C]/50 text-[#C9D1D8] border-[var(--ct-hairline)] opacity-35 cursor-default'
              }`}
            >
              <ChevronUp className="w-7 h-7 stroke-[2.2]" aria-hidden="true" />
            </button>
            <span className="ct-body text-[12px] text-[#C9D1D8] leading-tight whitespace-nowrap">
              {options.up ? options.up.label : '—'}
            </span>
          </div>

          {/* Current floor numeral in Brass */}
          <div className="flex flex-col items-center justify-center px-1 min-w-[34px]">
            <span className="ct-body ct-tabular text-[28px] font-bold leading-none text-[#C9A96E]">
              {options.currentNumeral}
            </span>
            <span className="ct-body text-[11px] text-[#C9D1D8] mt-0.5">
              {isLift ? 'Lift' : 'Stairs'}
            </span>
          </div>

          {/* Down button */}
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              disabled={!options.down || busy}
              onClick={() => options.down && onCall(options.down)}
              aria-label={
                options.down
                  ? `${kindWord} down to ${options.down.label.toLowerCase()}`
                  : `${kindWord} down unavailable`
              }
              data-testid="lift-call-down"
              className={`ct-focus-ring w-[56px] h-[56px] min-w-[var(--ct-target-min)] min-h-[var(--ct-target-min)] rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                options.down
                  ? 'bg-[#26323C] text-[#EEF1F3] border-[#8DB7AE] ring-2 ring-[#8DB7AE] hover:brightness-105'
                  : 'bg-[#26323C]/50 text-[#C9D1D8] border-[var(--ct-hairline)] opacity-35 cursor-default'
              }`}
            >
              <ChevronDown className="w-7 h-7 stroke-[2.2]" aria-hidden="true" />
            </button>
            <span className="ct-body text-[12px] text-[#C9D1D8] leading-tight whitespace-nowrap">
              {options.down ? options.down.label : '—'}
            </span>
          </div>
        </div>

        {isLift && reachableFloors.length > 0 && (
          <button
            type="button"
            onClick={() => setAllOpen((v) => !v)}
            aria-expanded={allOpen}
            className="ct-display ct-focus-ring min-h-[44px] px-3.5 rounded-full bg-[#26323C]/70 border border-[var(--ct-hairline)] text-[13px] font-normal text-[#EEF1F3] hover:brightness-105 cursor-pointer"
          >
            All floors
          </button>
        )}
      </Plate>
    </div>
  )
}
