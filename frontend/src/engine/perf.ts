export interface PerfSnapshot {
  drawnFps: number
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
}

function percentile95(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))
  return Math.round(sorted[idx] * 10) / 10
}

export class PerfTracker {
  private drawTimestamps: number[] = []
  private frameGaps: number[] = []
  private queueWaits: number[] = []
  private decodeTimes: number[] = []
  private tapLatencies: number[] = []
  private lastDrawTs = 0
  private stallsOver300ms = 0
  private longTasksOver100ms = 0
  private framesAhead = 0
  private inflight = 0
  private cacheBytes = 0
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
    this.publish()
  }

  recordQueueWait(ms: number): void {
    this.queueWaits.push(ms)
    if (this.queueWaits.length > 200) this.queueWaits.shift()
  }

  recordDecode(ms: number): void {
    this.decodeTimes.push(ms)
    if (this.decodeTimes.length > 200) this.decodeTimes.shift()
  }

  recordTapLatency(ms: number): void {
    this.tapLatencies.push(ms)
    if (this.tapLatencies.length > 100) this.tapLatencies.shift()
  }

  setBufferStats(framesAhead: number, inflight: number, cacheBytes: number): void {
    this.framesAhead = framesAhead
    this.inflight = inflight
    this.cacheBytes = cacheBytes
    this.publish()
  }

  resetWindow(): void {
    this.drawTimestamps = []
    this.frameGaps = []
    this.queueWaits = []
    this.decodeTimes = []
    this.tapLatencies = []
    this.lastDrawTs = 0
    this.stallsOver300ms = 0
    this.longTasksOver100ms = 0
    this.publish()
  }

  snapshot(): PerfSnapshot {
    const now = performance.now()
    const cutoff = now - 1000
    const recentDraws = this.drawTimestamps.filter((t) => t >= cutoff).length
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
    const jsHeapMb = mem ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null
    return {
      drawnFps: recentDraws,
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
    }
  }

  publish(): void {
    if (typeof window !== 'undefined') {
      ;(window as unknown as { __perf?: PerfSnapshot }).__perf = this.snapshot()
    }
  }

  destroy(): void {
    this.observer?.disconnect()
  }
}

export const globalPerf = new PerfTracker()
