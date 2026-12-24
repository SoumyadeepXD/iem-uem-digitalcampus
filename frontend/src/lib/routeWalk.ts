import type { RouteResponse } from '../api/client'
import { formatNodeId } from '../store/useViewerStore'

/** Expand a RouteResponse into an ordered list of node IDs to walk. */
export function expandRouteNodes(route: RouteResponse): string[] {
  const nodes: string[] = []
  for (const seg of route.segments) {
    const step = seg.step >= 0 ? 1 : -1
    for (let idx = seg.from_idx; step > 0 ? idx <= seg.to_idx : idx >= seg.to_idx; idx += step) {
      const id = formatNodeId(seg.path_id, idx)
      if (nodes[nodes.length - 1] !== id) {
        nodes.push(id)
      }
    }
  }
  return nodes
}

export function autoWalkIntervalMs(
  spacingM: number,
  speedMps: number,
  minIntervalMs: number,
): number {
  return Math.max(minIntervalMs, Math.round((spacingM / speedMps) * 1000))
}
