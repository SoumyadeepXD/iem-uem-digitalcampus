import { useEffect, useRef } from 'react'
import {
  pickBackMove,
  pickForwardMove,
  pickSideMove,
  pickTurnMove,
} from '../lib/moveControls'
import type { ComputedMove } from '../lib/moves'

interface UseStreetViewControlsOptions {
  moves: ComputedMove[]
  onMove: (move: ComputedMove) => void
  onToggleAutoWalk: () => void
  onToggleMap: () => void
  onEscape: () => void
}

export function useStreetViewControls({
  moves,
  onMove,
  onToggleAutoWalk,
  onToggleMap,
  onEscape,
}: UseStreetViewControlsOptions) {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        if (e.key === 'Escape') {
          onEscape()
        }
        return
      }

      switch (e.key) {
        case 'w':
        case 'W':
        case 'ArrowUp': {
          const m = pickForwardMove(moves)
          if (m) {
            e.preventDefault()
            onMove(m)
          }
          break
        }
        case 's':
        case 'S':
        case 'ArrowDown': {
          const m = pickBackMove(moves)
          if (m) {
            e.preventDefault()
            onMove(m)
          }
          break
        }
        case 'a':
        case 'A':
        case 'ArrowLeft': {
          const m = pickSideMove(moves, 'left')
          if (m) {
            e.preventDefault()
            onMove(m)
          }
          break
        }
        case 'd':
        case 'D':
        case 'ArrowRight': {
          const m = pickSideMove(moves, 'right')
          if (m) {
            e.preventDefault()
            onMove(m)
          }
          break
        }
        case 't':
        case 'T': {
          const m = pickTurnMove(moves)
          if (m) {
            e.preventDefault()
            onMove(m)
          }
          break
        }
        case ' ': {
          e.preventDefault()
          onToggleAutoWalk()
          break
        }
        case 'm':
        case 'M': {
          e.preventDefault()
          onToggleMap()
          break
        }
        case 'Escape': {
          onEscape()
          break
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [moves, onMove, onToggleAutoWalk, onToggleMap, onEscape])

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null
      return
    }
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    }
  }

  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || e.changedTouches.length !== 1) return

    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    const minSwipe = 40

    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) >= minSwipe) {
      const m = dy < 0 ? pickForwardMove(moves) : pickBackMove(moves)
      if (m) onMove(m)
    } else if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= minSwipe) {
      const m = pickSideMove(moves, dx < 0 ? 'left' : 'right')
      if (m) onMove(m)
    }
  }

  return { onTouchStart, onTouchEnd }
}
