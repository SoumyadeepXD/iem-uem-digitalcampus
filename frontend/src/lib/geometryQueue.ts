export interface QueuePathLike {
  id: string
  level_id: string
  polyline: number[][]
  status: string
  params?: Record<string, unknown>
}

export function pathNum(id: string): number {
  const m = id.match(/_path(\d{2})(?:_rev)?$/)
  return m ? Number.parseInt(m[1], 10) : 0
}

export function isRoomPathId(id: string): boolean {
  return pathNum(id) >= 21
}

export function needsGeometry(p: QueuePathLike): boolean {
  return Boolean(p.params?.needs_geometry) || p.polyline.length < 2
}

export function sortNeedsGeometry<T extends QueuePathLike>(paths: T[]): T[] {
  return paths.filter(needsGeometry).sort((a, b) => {
    const ra = isRoomPathId(a.id) ? 1 : 0
    const rb = isRoomPathId(b.id) ? 1 : 0
    if (ra !== rb) return ra - rb
    if (a.level_id !== b.level_id) return a.level_id.localeCompare(b.level_id)
    return a.id.localeCompare(b.id)
  })
}

export function computeLevelProgress<T extends QueuePathLike>(paths: T[]): {
  total: number
  remaining: number
  done: number
  published: number
} {
  const remaining = paths.filter(needsGeometry).length
  const total = paths.length
  return {
    total,
    remaining,
    done: total - remaining,
    published: paths.filter((p) => p.status === 'published').length,
  }
}
