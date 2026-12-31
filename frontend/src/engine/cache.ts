export type FrameTier = 't' | 'm' | 'f'

export type DecodedFrame = ImageBitmap | HTMLImageElement

export interface CacheEntry {
  key: string
  nodeId: string
  tier: FrameTier
  bitmap: DecodedFrame
  bytes: number
}

export function frameCacheKey(nodeId: string, tier: FrameTier): string {
  return `${nodeId}:${tier}`
}

export function estimateBitmapBytes(bitmap: DecodedFrame): number {
  const w = 'width' in bitmap ? bitmap.width : 0
  const h = 'height' in bitmap ? bitmap.height : 0
  return Math.max(1, w) * Math.max(1, h) * 4
}

function closeBitmap(bitmap: DecodedFrame): void {
  if ('close' in bitmap && typeof bitmap.close === 'function') {
    try {
      bitmap.close()
    } catch {
      // ignore
    }
  }
}

export class BitmapLRUCache {
  private map = new Map<string, CacheEntry>()
  private pinned = new Set<string>()
  private totalBytes = 0
  private budgetBytes: number
  private maxFullCount: number

  constructor(budgetMb = 96, maxFullCount = 4) {
    this.budgetBytes = budgetMb * 1024 * 1024
    this.maxFullCount = maxFullCount
  }

  configure(budgetMb: number, maxFullCount: number): void {
    this.budgetBytes = budgetMb * 1024 * 1024
    this.maxFullCount = maxFullCount
    this.evictIfNeeded()
  }

  setPinned(keys: Set<string>): void {
    this.pinned = keys
  }

  has(key: string): boolean {
    return this.map.has(key)
  }

  get(key: string): CacheEntry | undefined {
    const entry = this.map.get(key)
    if (!entry) return undefined
    this.map.delete(key)
    this.map.set(key, entry)
    return entry
  }

  set(nodeId: string, tier: FrameTier, bitmap: DecodedFrame, bytes?: number): void {
    const key = frameCacheKey(nodeId, tier)
    const b = bytes ?? estimateBitmapBytes(bitmap)
    const existing = this.map.get(key)
    if (existing) {
      this.totalBytes -= existing.bytes
      if (existing.bitmap !== bitmap) closeBitmap(existing.bitmap)
      this.map.delete(key)
    }
    this.map.set(key, { key, nodeId, tier, bitmap, bytes: b })
    this.totalBytes += b
    this.evictIfNeeded()
  }

  private evictIfNeeded(): void {
    // 1. Enforce full_res_cache_count
    let fullEntries = Array.from(this.map.values()).filter((e) => e.tier === 'f')
    while (fullEntries.length > this.maxFullCount) {
      const victim = fullEntries.find((e) => !this.pinned.has(e.key)) ?? fullEntries[0]
      if (!victim) break
      this.deleteKey(victim.key)
      fullEntries = fullEntries.filter((e) => e.key !== victim.key)
    }

    // 2. Enforce cache_budget_mb
    while (this.totalBytes > this.budgetBytes && this.map.size > 0) {
      let victimKey: string | null = null
      for (const k of this.map.keys()) {
        if (!this.pinned.has(k)) {
          victimKey = k
          break
        }
      }
      if (!victimKey) {
        // Only evict oldest if everything is pinned and we still exceed budget
        victimKey = this.map.keys().next().value ?? null
      }
      if (!victimKey) break
      this.deleteKey(victimKey)
    }
  }

  private deleteKey(key: string): void {
    const entry = this.map.get(key)
    if (!entry) return
    this.totalBytes -= entry.bytes
    closeBitmap(entry.bitmap)
    this.map.delete(key)
  }

  get bytesUsed(): number {
    return this.totalBytes
  }

  get size(): number {
    return this.map.size
  }

  clear(): void {
    for (const e of this.map.values()) {
      closeBitmap(e.bitmap)
    }
    this.map.clear()
    this.totalBytes = 0
  }
}
