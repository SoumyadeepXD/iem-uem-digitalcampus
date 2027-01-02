import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../engine/renderer'
import { buildLiftTimeline } from './liftLogic'
import { playLiftDing } from './liftSound'

export interface ActiveLiftTransition {
  fromNumeral: string
  toNumeral: string
  fromOrder: number
  toOrder: number
  floorsCrossed: number
  destLabel: string
  onSwap: () => Promise<void>
  isDestReady: () => boolean
  onDone: () => void
}

interface LiftTransitionProps {
  transition: ActiveLiftTransition | null
}

function orderToDisplay(order: number): string {
  return order === 0 ? 'G' : String(order)
}

export function LiftTransition({ transition }: LiftTransitionProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const leftDoorRef = useRef<HTMLDivElement | null>(null)
  const rightDoorRef = useRef<HTMLDivElement | null>(null)
  const numeralRef = useRef<HTMLSpanElement | null>(null)

  const [displayNumeral, setDisplayNumeral] = useState('')
  const [phase, setPhase] = useState<'closing' | 'closed' | 'waiting' | 'opening'>('closing')

  useEffect(() => {
    if (!transition) return

    let cancelled = false
    let skipped = false
    const anims: Animation[] = []
    const timers: number[] = []

    const finishAll = () => {
      if (cancelled) return
      cancelled = true
      skipped = true
      for (const t of timers) window.clearTimeout(t)
      for (const a of anims) {
        try {
          a.finish()
        } catch {
          // ignore
        }
      }
      void transition.onSwap().finally(() => {
        transition.onDone()
      })
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        finishAll()
      }
    }
    const onVis = () => {
      if (document.hidden) finishAll()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVis)

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(resolve, ms)
        timers.push(id)
      })

    const reduced = prefersReducedMotion()
    setDisplayNumeral(transition.fromNumeral)
    setPhase('closing')

    const run = async () => {
      if (reduced) {
        await transition.onSwap()
        if (cancelled) return
        setDisplayNumeral(transition.toNumeral)
        setPhase('opening')
        await sleep(800)
        if (!cancelled) transition.onDone()
        return
      }

      const tl = buildLiftTimeline(
        transition.fromOrder,
        transition.toOrder,
        transition.floorsCrossed,
      )

      const left = leftDoorRef.current
      const right = rightDoorRef.current
      const overlay = overlayRef.current
      if (!left || !right || !overlay) {
        await transition.onSwap()
        if (!cancelled) transition.onDone()
        return
      }

      // 1. Doors close (0..650ms, including 60ms settle)
      const aL = left.animate(
        [
          { transform: 'translateX(-100%)' },
          { transform: 'translateX(0%)', offset: 0.9 },
          { transform: 'translateX(3px)', offset: 0.95 },
          { transform: 'translateX(0%)' },
        ],
        { duration: tl.closeMs, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      )
      const aR = right.animate(
        [
          { transform: 'translateX(100%)' },
          { transform: 'translateX(0%)', offset: 0.9 },
          { transform: 'translateX(-3px)', offset: 0.95 },
          { transform: 'translateX(0%)' },
        ],
        { duration: tl.closeMs, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      )
      anims.push(aL, aR)
      await Promise.all([aL.finished.catch(() => {}), aR.finished.catch(() => {})])
      if (cancelled || skipped) return

      // 2. Swap node while doors are fully closed
      setPhase('closed')
      await transition.onSwap()
      if (cancelled || skipped) return

      // 3. Travel ticks + subtle 0.5px 8Hz vertical shake
      const shakeSteps = Math.max(2, Math.round((tl.travelMs / 1000) * 16))
      const shakeKeyframes: Keyframe[] = []
      for (let i = 0; i <= shakeSteps; i++) {
        const y = i === 0 || i === shakeSteps ? 0 : i % 2 === 0 ? 0.5 : -0.5
        shakeKeyframes.push({ transform: `translateY(${y}px)` })
      }
      const aShake = overlay.animate(shakeKeyframes, {
        duration: Math.max(120, tl.travelMs),
        easing: 'linear',
      })
      anims.push(aShake)

      for (const tickOrd of tl.ticks) {
        await sleep(tl.tickMs)
        if (cancelled || skipped) return
        setDisplayNumeral(orderToDisplay(tickOrd))
      }

      // 4. Arrival flash (120ms) + optional ding
      setDisplayNumeral(transition.toNumeral)
      playLiftDing()
      if (numeralRef.current) {
        const aFlash = numeralRef.current.animate(
          [{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }],
          { duration: tl.flashMs },
        )
        anims.push(aFlash)
      }

      await sleep(150)
      if (cancelled || skipped) return

      // Wait up to 1500ms if destination frame is not ready yet
      const waitStart = performance.now()
      if (!transition.isDestReady()) {
        setPhase('waiting')
        while (!transition.isDestReady() && performance.now() - waitStart < 1500) {
          await sleep(80)
          if (cancelled || skipped) return
        }
      }

      // 5. Doors open (800ms ease-out)
      setPhase('opening')
      const oL = left.animate(
        [{ transform: 'translateX(0%)' }, { transform: 'translateX(-105%)' }],
        { duration: tl.openMs, easing: 'ease-out', fill: 'forwards' },
      )
      const oR = right.animate(
        [{ transform: 'translateX(0%)' }, { transform: 'translateX(105%)' }],
        { duration: tl.openMs, easing: 'ease-out', fill: 'forwards' },
      )
      anims.push(oL, oR)
      await Promise.all([oL.finished.catch(() => {}), oR.finished.catch(() => {})])
      if (!cancelled) transition.onDone()
    }

    void run()

    return () => {
      cancelled = true
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVis)
      for (const t of timers) window.clearTimeout(t)
      for (const a of anims) {
        try {
          a.cancel()
        } catch {
          // ignore
        }
      }
    }
  }, [transition])

  if (!transition) return null

  const reduced = prefersReducedMotion()
  const dirArrow = transition.toOrder >= transition.fromOrder ? '▲' : '▼'

  if (reduced) {
    return (
      <div
        role="status"
        aria-label={transition.destLabel}
        data-testid="lift-reduced-caption"
        onClick={() => transition.onDone()}
        className="fixed inset-0 z-[600] pointer-events-auto flex items-center justify-center bg-[#26323C]/80 transition-opacity duration-300"
      >
        <div className="ct-ceramic rounded-[18px] px-6 py-4 text-center">
          <div className="ct-display text-[28px] font-light text-[#EEF1F3]">
            {transition.destLabel}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-label={`Lift moving to ${transition.destLabel}`}
      data-testid="lift-transition-overlay"
      data-phase={phase}
      onClick={() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      }}
      className="fixed inset-0 z-[600] pointer-events-auto border-[14px] border-[#26323C] overflow-hidden select-none flex flex-col"
      style={{ willChange: 'transform' }}
    >
      {/* Top Transom & Centred LED Floor Display */}
      <div className="relative z-20 flex items-center justify-center bg-[#18222A] border-b border-[rgba(238,241,243,0.16)] py-2.5 px-4">
        <div className="flex items-center gap-3 rounded-[14px] bg-[#111920] border border-[rgba(238,241,243,0.18)] px-5 py-1.5">
          <span className="ct-display text-[22px] font-normal text-[#8DB7AE]" aria-hidden="true">
            {phase === 'waiting' ? '•••' : dirArrow}
          </span>
          <span
            ref={numeralRef}
            data-testid="lift-led-numeral"
            className="ct-body ct-tabular text-[42px] sm:text-[48px] font-bold leading-none text-[#C9A96E]"
          >
            {displayNumeral}
          </span>
          <span className="ct-body text-[12px] text-[#C9D1D8] ml-1">
            {phase === 'closing'
              ? 'Doors closing'
              : phase === 'opening'
                ? 'Doors opening'
                : phase === 'waiting'
                  ? 'Arriving'
                  : transition.destLabel}
          </span>
        </div>
      </div>

      {/* Brushed titanium elevator gates */}
      <div className="relative flex-1 w-full flex overflow-hidden">
        <div
          ref={leftDoorRef}
          data-testid="lift-door-left"
          className="w-1/2 h-full border-r-[3px] border-[#1A232B]"
          style={{
            willChange: 'transform',
            transform: 'translateX(-100%)',
            backgroundImage:
              'repeating-linear-gradient(90deg, rgba(238,241,243,0.035) 0 1px, transparent 1px 3px), linear-gradient(90deg, #5F6C77, #9BA7B2 48%, #707D88 94%, #46515A)',
          }}
        />
        <div
          ref={rightDoorRef}
          data-testid="lift-door-right"
          className="w-1/2 h-full border-l-[3px] border-[#1A232B]"
          style={{
            willChange: 'transform',
            transform: 'translateX(100%)',
            backgroundImage:
              'repeating-linear-gradient(90deg, rgba(238,241,243,0.035) 0 1px, transparent 1px 3px), linear-gradient(90deg, #46515A, #707D88 6%, #9BA7B2 52%, #5F6C77)',
          }}
        />
      </div>
    </div>
  )
}
