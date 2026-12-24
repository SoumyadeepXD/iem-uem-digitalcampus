import type { MoveOut, PathOut } from '../api/client'
import { formatNodeId } from '../store/useViewerStore'
import { diff } from './angles'

export type MoveKind = MoveOut['k'] | 'forward'
export type MoveBucket = 'ahead' | 'right' | 'left' | 'behind'

export interface ComputedMove {
  k: MoveKind
  to: string
  b: number
  label: string
  rw: boolean
  rel: number
  bucket: MoveBucket
}

export function bucketForRel(rel: number): MoveBucket {
  const absRel = Math.abs(rel)
  if (absRel <= 35) return 'ahead'
  if (rel > 35 && rel <= 145) return 'right'
  if (rel >= -145 && rel < -35) return 'left'
  return 'behind'
}

export function getMoves(path: PathOut, idx: number): ComputedMove[] {
  const nodeRow = path.nodes[idx]
  if (!nodeRow) return []
  const heading = Number(nodeRow[4])

  const raw: Array<{ k: MoveKind; to: string; b: number; label: string; rw: boolean }> = []

  if (idx + 1 < path.node_count) {
    raw.push({
      k: 'forward',
      to: formatNodeId(path.id, idx + 1),
      b: heading,
      label: `Toward ${path.label_end}`,
      rw: false,
    })
  }

  if (path.twin_of == null && idx - 1 >= 0) {
    raw.push({
      k: 'back',
      to: formatNodeId(path.id, idx - 1),
      b: (heading + 180) % 360,
      label: `Toward ${path.label_start}`,
      rw: true,
    })
  }

  const explicit = path.moves?.[String(idx)] ?? []
  for (const m of explicit) {
    raw.push({
      k: m.k,
      to: m.to,
      b: m.b,
      label: m.label,
      rw: Boolean(m.rw),
    })
  }

  // Dedupe by target `to`, preferring non-rw
  const byTarget = new Map<string, ComputedMove>()
  for (const m of raw) {
    const rel = diff(heading, m.b)
    const computed: ComputedMove = {
      ...m,
      rel,
      bucket: bucketForRel(rel),
    }
    const existing = byTarget.get(m.to)
    if (!existing || (existing.rw && !computed.rw)) {
      byTarget.set(m.to, computed)
    }
  }

  return Array.from(byTarget.values())
}
