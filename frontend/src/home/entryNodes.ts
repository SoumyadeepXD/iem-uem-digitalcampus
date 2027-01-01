import type { BuildingOut, LevelOut } from '../api/client'
import { formatNodeId } from '../store/useViewerStore'

export function sToNodeId(pathId: string, sM?: number | null, spacingM = 1.0): string {
  const s = typeof sM === 'number' && Number.isFinite(sM) && sM > 0 ? sM : 0
  const idx = Math.max(0, Math.round(s / Math.max(0.2, spacingM)))
  return formatNodeId(pathId, idx)
}

export function resolveBuildingEntryNode(
  target: 'b1' | 'b23',
  buildings: BuildingOut[],
  levels: LevelOut[],
  fallbackStartNode?: string | null,
): string {
  const levelIds = new Set(levels.map((l) => l.id))

  if (target === 'b1') {
    const b1 = buildings.find((b) => {
      const id = b.id.toLowerCase()
      const name = b.name.toLowerCase()
      return id === 'block-1' || id === 'b1' || name.includes('block 1') || id === 'block-a'
    })
    if (b1?.entry_path_id) {
      return sToNodeId(b1.entry_path_id, b1.entry_s_m)
    }
    if (levelIds.has('block1_g')) return 'block1_g_path01:0000'
    if (levelIds.has('blockA_g')) return 'blockA_g_path01:0000'
  }

  if (target === 'b23') {
    const b23 = buildings.find((b) => {
      const id = b.id.toLowerCase()
      const name = b.name.toLowerCase()
      return (
        id === 'block-23' ||
        id === 'b23' ||
        name.includes('block 2') ||
        name.includes('b2') ||
        id === 'library'
      )
    })
    if (b23?.entry_path_id) {
      return sToNodeId(b23.entry_path_id, b23.entry_s_m)
    }
    if (levelIds.has('block23_g')) return 'block23_g_path01:0000'
    if (levelIds.has('library_g')) return 'library_g_path01:0000'
  }

  if (fallbackStartNode) return fallbackStartNode
  const floor = levels.find((l) => l.kind === 'floor')
  if (floor) return `${floor.id}_path01:0000`
  return 'outdoor_na_path01:0000'
}
