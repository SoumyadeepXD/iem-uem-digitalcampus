import { useEffect, useRef } from 'react'
import {
  pickArrowMoves,
  pickBehindMoves,
  pickLevelMoves,
} from '../lib/moveControls'
import type { ComputedMove } from '../lib/moves'

interface MoveOverlayProps {
  moves: ComputedMove[]
  onMove: (move: ComputedMove) => void
  onStartWalk: (dir: 1 | -1) => void
  onStopWalk: () => void
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

export function MoveOverlay({
  moves,
  onMove,
  onStartWalk,
  onStopWalk,
}: MoveOverlayProps) {
  const arrows = pickArrowMoves(moves)
  const behind = pickBehindMoves(moves)
  const levelMoves = pickLevelMoves(moves)

  const holdingRef = useRef(false)
  const holdDelayRef = useRef<number | null>(null)

  const clearHold = () => {
    if (holdDelayRef.current !== null) {
      window.clearTimeout(holdDelayRef.current)
      holdDelayRef.current = null
    }
    if (holdingRef.current) {
      holdingRef.current = false
      onStopWalk()
    }
  }

  useEffect(() => clearHold, [])

  const handleForwardPointerDown = () => {
    clearHold()
    // Start continuous walking immediately on hold (>120ms) or dispatch cleanly
    holdDelayRef.current = window.setTimeout(() => {
      holdingRef.current = true
      onStartWalk(1)
    }, 120)
  }

  return (
    <>
      {arrows.map((m) => {
        const xPct = 50 + (clamp(m.rel, -90, 90) / 90) * 40
        const yPct = m.bucket === 'ahead' ? 68 : 74
        const isForward = m.k === 'forward'
        return (
          <button
            key={`${m.k}:${m.to}`}
            type="button"
            aria-label={m.label}
            title={m.label}
            onClick={() => {
              if (!holdingRef.current) {
                onMove(m)
              }
              clearHold()
            }}
            onPointerDown={() => {
              if (isForward) handleForwardPointerDown()
            }}
            onPointerUp={clearHold}
            onPointerLeave={clearHold}
            onPointerCancel={clearHold}
            style={{
              left: `${xPct}%`,
              top: `${yPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute z-20 flex items-center justify-center rounded-full border border-white/30 bg-neutral-900/75 hover:bg-sky-600/90 text-white shadow-lg backdrop-blur-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              isForward ? 'w-14 h-14' : 'w-12 h-12'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="w-6 h-6"
              style={{ transform: `rotate(${m.rel}deg)` }}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 19V5" />
              <path d="M5 12l7-7 7 7" />
            </svg>
          </button>
        )
      })}

      {levelMoves.length > 0 && (
        <div
          className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2 max-w-[200px]"
          aria-label="Level and building transitions"
        >
          {levelMoves.map((m) => (
            <button
              key={`${m.k}:${m.to}`}
              type="button"
              aria-label={m.label}
              onClick={() => onMove(m)}
              className="px-3.5 py-2.5 rounded-xl bg-sky-600/90 hover:bg-sky-500 text-white text-sm font-medium shadow-lg backdrop-blur-sm border border-white/20 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              <span className="block text-[10px] uppercase tracking-wider text-sky-100/80">
                {m.k}
              </span>
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      )}

      {behind.length > 0 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
          {behind.map((m) => (
            <button
              key={`${m.k}:${m.to}`}
              type="button"
              aria-label={m.label}
              onClick={() => onMove(m)}
              className="px-3.5 py-2 rounded-full bg-neutral-900/80 hover:bg-neutral-800 text-neutral-100 text-xs sm:text-sm font-medium border border-white/20 shadow-lg backdrop-blur-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              {m.k === 'turn' ? '↻ Turn around' : m.k === 'back' ? '↓ Back' : m.label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
