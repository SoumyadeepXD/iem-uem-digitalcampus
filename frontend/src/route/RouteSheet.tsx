import { ArrowUp, ArrowUpDown, CornerUpLeft, CornerUpRight, DoorOpen, Footprints, Play } from 'lucide-react'
import type { PlaceOut, RouteResponse } from '../api/client'
import { Sheet } from '../ui/Sheet'
import { SignButton } from '../ui/SignButton'

interface RouteSheetProps {
  open: boolean
  fromLabel: string
  destination: PlaceOut | null
  route: RouteResponse | null
  loading: boolean
  error: string | null
  accessible: boolean
  speedMultiplier: 1 | 2 | 3
  onToggleAccessible: (val: boolean) => void
  onChangeSpeed: (speed: 1 | 2 | 3) => void
  onStartWalkthrough: () => void
  onWalkHere?: (nodeId: string) => void
  onJumpToStep: (nodeId: string) => void
  onClose: () => void
}

function StepIcon({ icon }: { icon?: string | null }) {
  if (icon === 'left' || icon === 'slight_left') return <CornerUpLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
  if (icon === 'right' || icon === 'slight_right') return <CornerUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
  if (icon === 'stairs') return <Footprints className="w-4 h-4 shrink-0" aria-hidden="true" />
  if (icon === 'lift') return <ArrowUpDown className="w-4 h-4 shrink-0" aria-hidden="true" />
  if (icon === 'entrance') return <DoorOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
  return <ArrowUp className="w-4 h-4 shrink-0" aria-hidden="true" />
}

export function RouteSheet({
  open,
  fromLabel,
  destination,
  route,
  loading,
  error,
  accessible,
  speedMultiplier,
  onToggleAccessible,
  onChangeSpeed,
  onStartWalkthrough,
  onWalkHere,
  onJumpToStep,
  onClose,
}: RouteSheetProps) {
  if (!open) return null

  const mins = route ? Math.max(1, Math.round(route.est_seconds / 60)) : 0

  return (
    <Sheet
      open={open}
      title={destination ? `Directions to ${destination.name}` : 'Directions'}
      onClose={onClose}
      testId="route-sheet"
    >
      <div className="space-y-4">
        <div className="rounded-[10px] border border-[rgba(238,241,243,0.16)] bg-[#26323C] p-3 space-y-1.5 text-[14px]">
          <div className="flex justify-between gap-2">
            <span className="text-[#C9D1D8]">From</span>
            <span className="font-semibold text-[#EEF1F3] truncate">{fromLabel}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#C9D1D8]">To</span>
            <span className="font-semibold text-[#EEF1F3] truncate">{destination?.name ?? 'Destination'}</span>
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 rounded-[10px] border border-[rgba(238,241,243,0.16)] px-3 py-2.5 min-h-[48px] cursor-pointer">
          <span className="ct-display text-[14px] font-semibold text-[#EEF1F3]">Avoid stairs</span>
          <input
            type="checkbox"
            checked={accessible}
            onChange={(e) => onToggleAccessible(e.target.checked)}
            className="w-5 h-5 accent-[#8DB7AE]"
          />
        </label>

        {loading && <div className="text-[14px] text-[#C9D1D8]">Finding the shortest route…</div>}

        {error && (
          <div className="rounded-[10px] border border-[#D97777] bg-[#D97777]/15 p-3 space-y-2.5 text-[14px] text-[#EEF1F3]">
            <div>
              {error.includes('accessible')
                ? 'No step-free route is available to this room yet.'
                : 'No walking route to this room yet. Use Walk here to jump there.'}
            </div>
            {destination?.node_id && onWalkHere && (
              <SignButton
                variant="light"
                className="w-full"
                onClick={() => onWalkHere(destination.node_id!)}
              >
                <Footprints className="w-4 h-4" aria-hidden="true" />
                <span>Walk here</span>
              </SignButton>
            )}
          </div>
        )}

        {route && !loading && (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="ct-display ct-tabular text-[20px] font-bold text-[#EEF1F3]">
                about {Math.round(route.distance_m)} m, about {mins} min
              </div>
              <div className="flex items-center gap-1" role="group" aria-label="Walkthrough speed">
                {([1, 2, 3] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => onChangeSpeed(sp)}
                    className={`ct-display ct-tabular ct-focus-ring min-h-[36px] min-w-[36px] rounded-[8px] border px-2 text-[13px] font-semibold cursor-pointer ${
                      speedMultiplier === sp
                        ? 'bg-[#EEF1F3] text-[#26323C] border-[#8DB7AE]'
                        : 'bg-[#26323C] text-[#C9D1D8] border-[rgba(238,241,243,0.16)]'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            <SignButton variant="teal" className="w-full" onClick={onStartWalkthrough}>
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Start walkthrough</span>
            </SignButton>

            <ol className="divide-y divide-[rgba(238,241,243,0.12)] border-t border-[rgba(238,241,243,0.12)]">
              {route.instructions.map((step, i) => (
                <li key={`${step.node_id}-${i}`}>
                  <button
                    type="button"
                    onClick={() => onJumpToStep(step.node_id)}
                    className="ct-focus-ring w-full text-left py-3 px-1 min-h-[48px] flex items-center justify-between gap-3 hover:bg-white/5 rounded cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[14px] text-[#EEF1F3]">
                      <StepIcon icon={step.icon} />
                      <span>{step.text}</span>
                    </span>
                    {step.distance_m > 0 && (
                      <span className="ct-tabular text-[13px] text-[#C9D1D8] shrink-0">
                        about {Math.round(step.distance_m)} m
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </Sheet>
  )
}
