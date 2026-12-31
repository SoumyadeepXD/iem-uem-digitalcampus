import { useEffect, useState } from 'react'
import { globalPerf, type PerfSnapshot } from '../engine/perf'

export function PerfHUD() {
  const [snap, setSnap] = useState<PerfSnapshot>(() => globalPerf.snapshot())
  const showHud =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('perf') === '1'

  useEffect(() => {
    globalPerf.publish()
    const id = window.setInterval(() => {
      globalPerf.publish()
      if (showHud) {
        setSnap(globalPerf.snapshot())
      }
    }, 200)
    return () => window.clearInterval(id)
  }, [showHud])

  if (!showHud) return null

  return (
    <div
      className="pointer-events-none fixed top-16 left-3 z-[800] rounded-lg bg-black/85 border border-white/20 px-3 py-2 text-[11px] font-mono text-emerald-300 space-y-0.5"
      aria-label="Performance HUD"
    >
      <div>
        drawCalls/s: {snap.drawCallsPerSec} | distinct/s: {snap.distinctFramesPerSec} (nom {snap.nominalFramesPerSec})
      </div>
      <div>
        maxHold: {snap.maxHoldMs}ms | blended: {snap.blendedFramesPct}% | ahead: {snap.framesAhead} | inflight: {snap.inflight}
      </div>
      <div>
        qWait p95: {snap.queueWaitP95Ms}ms | decode p95: {snap.decodeP95Ms}ms | tap p95: {snap.tapLatencyP95Ms}ms
      </div>
      <div>
        gap p95: {snap.frameGapP95Ms}ms | stalls&gt;300ms: {snap.stallsOver300ms} | longTasks: {snap.longTasksOver100ms}
      </div>
      <div>
        cache: {snap.cacheMb}MB | heap: {snap.jsHeapMb ?? 'n/a'}MB
      </div>
    </div>
  )
}
