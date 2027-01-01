import type { PathOut } from '../api/client'

/** Returns true for lab/room paths (NN >= 21). */
export function isRoomPath(pathId: string): boolean {
  const m = pathId.match(/_path(\d{2})(?:_rev)?$/)
  return m ? Number.parseInt(m[1], 10) >= 21 : false
}

/** Finds an explicit junction/entrance target leading out of a room path to a corridor. */
export function findRoomExitTarget(path: PathOut | null | undefined): string | null {
  if (!path || !isRoomPath(path.id)) return null
  for (const list of Object.values(path.moves ?? {})) {
    for (const m of list) {
      if (m.k !== 'junction' && m.k !== 'entrance') continue
      const targetPath = m.to.split(':')[0] ?? ''
      if (targetPath && !isRoomPath(targetPath)) {
        return m.to
      }
    }
  }
  return null
}
