import { ChevronDown, ChevronUp, Lock, RotateCw } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ComputedMove } from '../lib/moves'

interface WalkPadProps {
  hasForward: boolean
  hasBack: boolean
  turnMove: ComputedMove | null
  buffering: boolean
  cruise: boolean
  onStepForward: () => void
  onStepBack: () => void
  onStartWalk: (dir: 1 | -1) => void
  onStopWalk: () => void
  onCruiseStart: () => void
  onCruiseStop: () => void
  onTurnAround: (move: ComputedMove) => void
  onFirstInput?: () => void
}

export function WalkPad({
  hasForward,
  hasBack,
  turnMove,
  buffering,
  cruise,
  onStepForward,
  onStepBack,
  onStartWalk,
  onStopWalk,
  onCruiseStart,
  onCruiseStop,
  onTurnAround,
  onFirstInput,
}: WalkPadProps) {
  const holdTimerRef = useRef<number | null>(null)
  const startYRef = useRef<number | null>(null)
  const heldRef = useRef(false)
  const [swipingUp, setSwipingUp] = useState(false)

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }

  const handleForwardPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!hasForward) return
    onFirstInput?.()
    if (cruise) {
      onCruiseStop()
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    startYRef.current = e.clientY
    heldRef.current = false
    setSwipingUp(false)
    clearHold()
    holdTimerRef.current = window.setTimeout(() => {
      heldRef.current = true
      onStartWalk(1)
    }, 180)
  }

  const handleForwardPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (startYRef.current === null) return
    if (startYRef.current - e.clientY > 28) {
      setSwipingUp(true)
    }
  }

  const handleForwardPointerUp = () => {
    clearHold()
    if (swipingUp && hasForward) {
      startYRef.current = null
      setSwipingUp(false)
      onCruiseStart()
      return
    }
    startYRef.current = null
    setSwipingUp(false)
    if (heldRef.current) {
      onStopWalk()
      heldRef.current = false
    } else if (hasForward && !cruise) {
      onStepForward()
    }
  }

  return (
    <div className="flex flex-col items-end gap-2 select-none" data-testid="walk-pad">
      {cruise && (
        <button
          type="button"
          onClick={onCruiseStop}
          className="ct-display ct-focus-ring inline-flex items-center gap-1.5 rounded-full bg-[#0FA38F] text-[#1D2A36] border border-[#1D2A36] px-3 py-1.5 text-[12px] font-bold ct-sign-edge cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Cruise on · tap to stop</span>
        </button>
      )}

      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          disabled={!hasForward}
          onPointerDown={handleForwardPointerDown}
          onPointerMove={handleForwardPointerMove}
          onPointerUp={handleForwardPointerUp}
          onPointerCancel={handleForwardPointerUp}
          aria-label={cruise ? 'Stop cruise walk' : 'Walk forward'}
          data-testid="walk-forward"
          className="relative ct-focus-ring w-[72px] h-[72px] rounded-[12px] bg-[#F6F7F4] text-[#1D2A36] border border-[rgba(29,42,54,0.25)] ct-sign-edge flex items-center justify-center disabled:opacity-40 cursor-pointer active:translate-y-[1px]"
        >
          {buffering && (
            <span
              aria-hidden="true"
              className="absolute inset-1 rounded-[9px] border-2 border-[#0FA38F] border-t-transparent animate-spin"
            />
          )}
          <ChevronUp className="w-9 h-9 stroke-[2.75]" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2">
          {turnMove && (
            <button
              type="button"
              onClick={() => {
                onFirstInput?.()
                onTurnAround(turnMove)
              }}
              aria-label="Turn around"
              data-testid="walk-turn"
              className="ct-focus-ring w-[52px] h-[52px] rounded-[12px] bg-[#1D2A36] text-[#F6F7F4] border border-[rgba(246,247,244,0.16)] ct-sign-edge flex items-center justify-center cursor-pointer hover:bg-[#253646]"
            >
              <RotateCw className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            disabled={!hasBack}
            onClick={() => {
              onFirstInput?.()
              onStepBack()
            }}
            aria-label="Step back"
            data-testid="walk-back"
            className="ct-focus-ring w-[52px] h-[52px] rounded-[12px] bg-[#1D2A36] text-[#F6F7F4] border border-[rgba(246,247,244,0.16)] ct-sign-edge flex items-center justify-center disabled:opacity-40 cursor-pointer hover:bg-[#253646]"
          >
            <ChevronDown className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Desktop keyboard hint */}
      <div className="hidden lg:block rounded-full bg-[#1D2A36]/95 border border-[rgba(246,247,244,0.16)] px-3 py-1 text-[12px] text-[#A9B6C2]">
        W A S D · T turn · Space pause · M map · ? help
      </div>
    </div>
  )
}
