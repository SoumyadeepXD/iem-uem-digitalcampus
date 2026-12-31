import { Pause, Play, Square } from 'lucide-react'
import { Plate } from '../ui/Plate'

interface RouteBannerProps {
  instructionText: string
  remainingMeters: number
  playing: boolean
  arrived: boolean
  onPauseResume: () => void
  onStop: () => void
}

export function RouteBanner({
  instructionText,
  remainingMeters,
  playing,
  arrived,
  onPauseResume,
  onStop,
}: RouteBannerProps) {
  return (
    <Plate
      variant="dark"
      data-testid="route-banner"
      className="px-3.5 py-2.5 flex items-center justify-between gap-3 border-[#0FA38F]"
    >
      <div className="min-w-0">
        <div className="ct-display font-semibold text-[15px] text-[#F6F7F4] truncate">
          {instructionText}
        </div>
        {!arrived && (
          <div className="ct-body ct-tabular text-[13px] text-[#A9B6C2]">
            about {Math.max(0, Math.round(remainingMeters))} m remaining
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {!arrived && (
          <button
            type="button"
            onClick={onPauseResume}
            className="ct-display ct-focus-ring min-h-[40px] px-3 rounded-[10px] bg-[#0FA38F] text-[#1D2A36] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {playing ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
            <span>{playing ? 'Pause' : 'Resume'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onStop}
          className="ct-display ct-focus-ring min-h-[40px] px-3 rounded-[10px] bg-[#1D2A36] border border-[rgba(246,247,244,0.2)] text-[#F6F7F4] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Square className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Stop</span>
        </button>
      </div>
    </Plate>
  )
}
