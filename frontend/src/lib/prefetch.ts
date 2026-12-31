import type { PathOut } from '../api/client'
import { parseNodeId } from '../store/useViewerStore'

export function frameUrlFor(path: Pick<PathOut, 'frame_base'>, idx: number): string {
  return `${path.frame_base}${String(idx).padStart(4, '0')}.webp`
}

export function moveUrlFor(path: Pick<PathOut, 'frame_base' | 'tiers'>, idx: number): string {
  const hasM = (path.tiers ?? []).includes('m')
  return hasM
    ? `${path.frame_base}${String(idx).padStart(4, '0')}_m.webp`
    : frameUrlFor(path, idx)
}

export function thumbUrlFor(path: Pick<PathOut, 'frame_base'>, idx: number): string {
  return `${path.frame_base}${String(idx).padStart(4, '0')}_t.webp`
}

export interface PrefetchPlan {
  frameUrls: string[]
  thumbUrls: string[]
  pathIdsToFetch: string[]
}

export function planPrefetch(
  idx: number,
  lastDir: 1 | -1,
  path: PathOut,
  pathCache: Map<string, PathOut>,
  prefetchAhead = 5,
): PrefetchPlan {
  const frameUrls: string[] = []
  const thumbUrls: string[] = []
  const seenFrames = new Set<string>()
  const seenThumbs = new Set<string>()
  const pathIdsToFetch = new Set<string>()

  const pushFrame = (p: PathOut, i: number) => {
    if (i < 0 || i >= p.node_count) return
    const url = frameUrlFor(p, i)
    if (!seenFrames.has(url)) {
      seenFrames.add(url)
      frameUrls.push(url)
    }
  }

  const pushThumb = (p: PathOut, i: number) => {
    if (i < 0 || i >= p.node_count) return
    const url = thumbUrlFor(p, i)
    if (!seenThumbs.has(url)) {
      seenThumbs.add(url)
      thumbUrls.push(url)
    }
  }

  // 1. Next prefetch_ahead nodes along lastDir
  for (let step = 1; step <= prefetchAhead; step++) {
    pushFrame(path, idx + step * lastDir)
  }

  // 2. Explicit move targets and their next 2 nodes
  const explicit = path.moves?.[String(idx)] ?? []
  for (const m of explicit) {
    const parsed = parseNodeId(m.to)
    if (!parsed) continue
    const targetPath = pathCache.get(parsed.pathId)
    if (!targetPath) {
      pathIdsToFetch.add(parsed.pathId)
      continue
    }
    pushFrame(targetPath, parsed.idx)
    pushFrame(targetPath, parsed.idx + 1)
    pushFrame(targetPath, parsed.idx + 2)
  }

  // 3. Thumbs for everything else within 10 nodes on current path
  for (let offset = -10; offset <= 10; offset++) {
    const targetIdx = idx + offset
    if (targetIdx === idx || targetIdx < 0 || targetIdx >= path.node_count) continue
    const fUrl = frameUrlFor(path, targetIdx)
    if (!seenFrames.has(fUrl)) {
      pushThumb(path, targetIdx)
    }
  }

  return {
    frameUrls,
    thumbUrls,
    pathIdsToFetch: Array.from(pathIdsToFetch),
  }
}

export class ImageLRUCache {
  private maxSize: number
  private map = new Map<string, HTMLImageElement>()

  constructor(maxSize = 80) {
    this.maxSize = maxSize
  }

  setMaxSize(maxSize: number) {
    this.maxSize = maxSize
    while (this.map.size > this.maxSize) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) this.map.delete(oldest)
      else break
    }
  }

  has(url: string): boolean {
    return this.map.has(url)
  }

  get(url: string): HTMLImageElement | undefined {
    const val = this.map.get(url)
    if (!val) return undefined
    this.map.delete(url)
    this.map.set(url, val)
    return val
  }

  set(url: string, img: HTMLImageElement) {
    if (this.map.has(url)) this.map.delete(url)
    this.map.set(url, img)
    while (this.map.size > this.maxSize) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) this.map.delete(oldest)
      else break
    }
  }

  get size(): number {
    return this.map.size
  }
}

export const globalImageCache = new ImageLRUCache(80)

export async function prefetchUrl(
  url: string,
  cache: ImageLRUCache,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted || cache.get(url)) return
  try {
    const res = await fetch(url, { signal })
    if (!res.ok || signal.aborted) return
    const blob = await res.blob()
    if (signal.aborted) return
    const objUrl = URL.createObjectURL(blob)
    const img = new Image()
    img.src = objUrl
    if (typeof img.decode === 'function') {
      await img.decode().catch(() => undefined)
    }
    URL.revokeObjectURL(objUrl)
    if (!signal.aborted) {
      cache.set(url, img)
    }
  } catch {
    // Ignore aborted or network errors during speculative prefetch
  }
}
