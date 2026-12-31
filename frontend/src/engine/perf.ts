export interface PerfSnapshot {
  drawnFps: number
  drawCallsPerSec: number
  distinctFramesPerSec: number
  nominalFramesPerSec: number
  maxHoldMs: number
  blendedFramesPct: number
  framesAhead: number
  inflight: number
  queueWaitP95Ms: number
  decodeP95Ms: number
  frameGapP95Ms: number
  cacheMb: number
  longTasksOver100ms: number
  stallsOver300ms: number
  jsHeapMb: number | null
  tapLatencyP95Ms: number
  warmTapLatencyP95Ms: number
  coldThumbLatencyP95Ms: number
}

function percentile95(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))
  return Math.round(sorted[idx] * 10) / 10
}

export class PerfTracker {
  private drawTimestamps: number[] = []
  private distinctTimestamps: number[] = []
  private frameGaps: number[] = []
  private queueWaits: number[] = []
  private decodeTimes: number[] = []
  private tapLatencies: number[] = []
  private warmTapLatencies: number[] = []
  private coldThumbLatencies: number[] = []
  private pendingTap: { ts: number; warm: boolean } | null = null
  private lastDrawTs = 0
  private lastDistinctKey: string | null = null
  private lastDistinctTs = 0
  private maxHoldMs = 0
  private walkDrawCount = 0
  private walkBlendedCount = 0
  private nominalFramesPerSec = 0
  private stallsOver300ms = 0
  private longTasksOver100ms = 0
  private framesAhead = 0
  private inflight = 0
  private cacheBytes = 0
  private lastPublishTs = 0
  private observer: PerformanceObserver | null = null

  constructor() {
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        this.observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.duration > 100) {
              this.longTasksOver100ms += 1
            }
          }
        })
        this.observer.observe({ entryTypes: ['longtask'] })
      } catch {
        this.observer = null
      }
    }
  }

  setNominalFramesPerSec(fps: number): void {
    this.nominalFramesPerSec = Math.round(fps * 100) / 100
  }

  markTapStart(warm: boolean, now = performance.now()): void {
    this.pendingTap = { ts: now, warm }
  }

  recordWalkRender(
    frameKey: string,
    isBlended: boolean,
    walking: boolean,
    now = performance.now(),
  ): void {
    if (walking) {
      this.walkDrawCount += 1
      if (isBlended) this.walkBlendedCount += 1
      if (this.lastDistinctTs > 0 && frameKey === this.lastDistinctKey) {
        const hold = now - this.lastDistinctTs
        if (hold > this.maxHoldMs) this.maxHoldMs = hold
      }
    }
    if (frameKey !== this.lastDistinctKey) {
      this.lastDistinctKey = frameKey
      this.lastDistinctTs = now
      this.distinctTimestamps.push(now)
      const cutoff = now - 1000
      while (this.distinctTimestamps.length > 0 && this.distinctTimestamps[0] < cutoff) {
        this.distinctTimestamps.shift()
      }
    }
  }

  recordDraw(now = performance.now()): void {
    this.drawTimestamps.push(now)
    const cutoff = now - 1000
    while (this.drawTimestamps.length > 0 && this.drawTimestamps[0] < cutoff) {
      this.drawTimestamps.shift()
    }
    if (this.lastDrawTs > 0) {
      const gap = now - this.lastDrawTs
      this.frameGaps.push(gap)
      if (this.frameGaps.length > 300) this.frameGaps.shift()
      if (gap > 300) this.stallsOver300ms += 1
    }
    this.lastDrawTs = now

    if (this.pendingTap) {
      const dt = now - this.pendingTap.ts
      this.tapLatencies.push(dt)
      if (this.tapLatencies.length > 100) this.tapLatencies.shift()
      if (this.pendingTap.warm) {
        this.warmTapLatencies.push(dt)
        if (this.warmTapLatencies.length > 100) this.warmTapLatencies.shift()
      } else {
        this.coldThumbLatencies.push(dt)
        if (this.coldThumbLatencies.length > 100) this.coldThumbLatencies.shift()
      }
      this.pendingTap = null
    }
    if (now - this.lastPublishTs >= 200) {
      this.lastPublishTs = now
      this.publish()
    }
  }

  recordQueueWait(ms: number): void {
    this.queueWaits.push(ms)
    if (this.queueWaits.length > 200) this.queueWaits.shift()
  }

  recordDecode(ms: number): void {
    this.decodeTimes.push(ms)
    if (this.decodeTimes.length > 200) this.decodeTimes.shift()
  }

  recordTapLatency(ms: number, warm = true): void {
    this.tapLatencies.push(ms)
    if (this.tapLatencies.length > 100) this.tapLatencies.shift()
    if (warm) {
      this.warmTapLatencies.push(ms)
      if (this.warmTapLatencies.length > 100) this.warmTapLatencies.shift()
    } else {
      this.coldThumbLatencies.push(ms)
      if (this.coldThumbLatencies.length > 100) this.coldThumbLatencies.shift()
    }
  }

  setBufferStats(framesAhead: number, inflight: number, cacheBytes: number): void {
    this.framesAhead = framesAhead
    this.inflight = inflight
    this.cacheBytes = cacheBytes
  }

  resetWindow(): void {
    this.drawTimestamps = []
    this.distinctTimestamps = []
    this.frameGaps = []
    this.queueWaits = []
    this.decodeTimes = []
    this.lastDrawTs = 0
    this.lastDistinctTs = 0
    this.maxHoldMs = 0
    this.walkDrawCount = 0
    this.walkBlendedCount = 0
    this.stallsOver300ms = 0
    this.longTasksOver100ms = 0
    this.publish()
  }

  snapshot(): PerfSnapshot {
    const now = performance.now()
    const cutoff = now - 1000
    const recentDraws = this.drawTimestamps.filter((t) => t >= cutoff).length
    const recentDistinct = this.distinctTimestamps.filter((t) => t >= cutoff).length
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
    const jsHeapMb = mem ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null
    const blendedFramesPct =
      this.walkDrawCount > 0
        ? Math.round((this.walkBlendedCount / this.walkDrawCount) * 1000) / 10
        : 0

    return {
      drawnFps: recentDraws,
      drawCallsPerSec: recentDraws,
      distinctFramesPerSec: recentDistinct,
      nominalFramesPerSec: this.nominalFramesPerSec,
      maxHoldMs: Math.round(this.maxHoldMs * 10) / 10,
      blendedFramesPct,
      framesAhead: this.framesAhead,
      inflight: this.inflight,
      queueWaitP95Ms: percentile95(this.queueWaits),
      decodeP95Ms: percentile95(this.decodeTimes),
      frameGapP95Ms: percentile95(this.frameGaps),
      cacheMb: Math.round((this.cacheBytes / (1024 * 1024)) * 10) / 10,
      longTasksOver100ms: this.longTasksOver100ms,
      stallsOver300ms: this.stallsOver300ms,
      jsHeapMb,
      tapLatencyP95Ms: percentile95(this.tapLatencies),
      warmTapLatencyP95Ms: percentile95(this.warmTapLatencies),
      coldThumbLatencyP95Ms: percentile95(this.coldThumbLatencies),
    }
  }

  publish(): void {
    if (typeof window !== 'undefined') {
      ;(window as unknown as { __perf?: PerfSnapshot }).__perf = this.snapshot()
    }
  }
}

export const globalPerf = new PerfTracker()
