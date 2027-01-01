import { ChevronDown, ChevronUp, Lock, RotateCw } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ComputedMove } from '../lib/moves'
import type { WalkControlMode } from '../store/useA11yStore'

interface WalkPadProps {
  hasForward: boolean
  hasBack: boolean
  turnMove: ComputedMove | null
  buffering: boolean
  cruise: boolean
  walkMode?: WalkControlMode
  tapWalking?: boolean
  onTapWalkToggle?: () => void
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
  walkMode = 'hold',
  tapWalking = false,
  onTapWalkToggle,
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
    if (walkMode === 'tap') {
      return
    }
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
    if (walkMode === 'tap') return
    if (startYRef.current === null) return
    if (startYRef.current - e.clientY > 28) {
      setSwipingUp(true)
    }
  }

  const handleForwardPointerUp = () => {
    if (walkMode === 'tap') {
      if (hasForward) onTapWalkToggle?.()
      return
    }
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

  const handleForwardKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (walkMode === 'tap' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      onFirstInput?.()
      if (hasForward) onTapWalkToggle?.()
    }
  }

  return (
    <div className="flex flex-col items-end gap-2 select-none" data-testid="walk-pad">
      {(cruise || tapWalking) && (
        <button
          type="button"
          onClick={() => {
            if (tapWalking) onTapWalkToggle?.()
            else onCruiseStop()
          }}
          className="ct-display ct-focus-ring ct-target inline-flex items-center gap-1.5 rounded-full bg-[#8DB7AE] text-[#26323C] border border-[#26323C] px-3.5 py-1.5 text-[13px] font-medium cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{tapWalking ? 'Walking, tap to stop' : 'Cruise on, tap to stop'}</span>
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
          onKeyDown={handleForwardKeyDown}
          aria-label={
            tapWalking
              ? 'Stop walking'
              : cruise
                ? 'Stop cruise walk'
                : walkMode === 'tap'
                  ? 'Start walking forward'
                  : 'Walk forward'
          }
          data-testid="walk-forward"
          className={`relative ct-focus-ring w-[72px] h-[72px] min-w-[var(--ct-target-min)] min-h-[var(--ct-target-min)] rounded-[14px] flex items-center justify-center disabled:opacity-40 cursor-pointer active:translate-y-[1px] ${
            tapWalking || cruise
              ? 'bg-[#8DB7AE] text-[#26323C] border border-[#8DB7AE]'
              : 'bg-[#EEF1F3] text-[#26323C] border border-[rgba(38,50,60,0.25)]'
          }`}
        >
          {buffering && (
            <span
              aria-hidden="true"
              className="absolute inset-1 rounded-[10px] border-2 border-[#8DB7AE] border-t-transparent animate-spin"
            />
          )}
          <ChevronUp className="w-9 h-9 stroke-[2.5]" aria-hidden="true" />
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
              className="ct-focus-ring ct-ceramic ct-ceramic-interactive w-[52px] h-[52px] min-w-[var(--ct-target-min)] min-h-[var(--ct-target-min)] rounded-[14px] text-[#EEF1F3] flex items-center justify-center cursor-pointer"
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
            className="ct-focus-ring ct-ceramic ct-ceramic-interactive w-[52px] h-[52px] min-w-[var(--ct-target-min)] min-h-[var(--ct-target-min)] rounded-[14px] text-[#EEF1F3] flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <ChevronDown className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Desktop keyboard hint */}
      <div className="hidden lg:block ct-ceramic rounded-full px-3.5 py-1 text-[12px] text-[#C9D1D8]">
        W A S D, T turn, D describe, M map, ? help
      </div>
    </div>
  )
}
