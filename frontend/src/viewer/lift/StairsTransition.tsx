import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../engine/renderer'

export interface ActiveStairsTransition {
  direction: 'up' | 'down'
  destLabel: string
  onSwap: () => Promise<void>
  onDone: () => void
}

interface StairsTransitionProps {
  transition: ActiveStairsTransition | null
}

export function StairsTransition({ transition }: StairsTransitionProps) {
  const paneRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!transition) return
    let cancelled = false
    const reduced = prefersReducedMotion()

    const run = async () => {
      await transition.onSwap()
      if (cancelled) return
      const el = paneRef.current
      if (el) {
        const keyframes = reduced
          ? [{ opacity: 1 }, { opacity: 0 }]
          : transition.direction === 'up'
            ? [{ transform: 'translateY(0%)' }, { transform: 'translateY(-30%)', opacity: 0 }]
            : [{ transform: 'translateY(0%)' }, { transform: 'translateY(30%)', opacity: 0 }]
        const anim = el.animate(keyframes, {
          duration: reduced ? 300 : 700,
          easing: 'ease-out',
          fill: 'forwards',
        })
        await anim.finished.catch(() => {})
      } else {
        await new Promise((r) => window.setTimeout(r, reduced ? 300 : 700))
      }
      if (!cancelled) transition.onDone()
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [transition])

  if (!transition) return null

  return (
    <div
      ref={paneRef}
      role="status"
      aria-label={transition.destLabel}
      data-testid="stairs-transition-overlay"
      className="fixed inset-0 z-[600] pointer-events-auto flex items-center justify-center bg-[#1D2A36]/80"
      style={{ willChange: 'transform, opacity' }}
    >
      <div className="rounded-[10px] bg-[#1D2A36] border border-[rgba(246,247,244,0.2)] px-6 py-4 ct-sign-edge">
        <span className="ct-display text-[28px] font-bold text-[#F6F7F4]">
          {transition.destLabel}
        </span>
      </div>
    </div>
  )
}
