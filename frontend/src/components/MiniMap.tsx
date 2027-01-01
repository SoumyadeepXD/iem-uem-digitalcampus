import { useEffect, useMemo, useState } from 'react'
import {
  fetchLevelOverview,
  fetchNearest,
  type LevelOut,
  type LevelOverview,
  type PathOut,
  type RouteResponse,
} from '../api/client'
import { useViewerStore } from '../store/useViewerStore'
import { PlanMap, type PlanMapPosition } from './PlanMap'

interface MiniMapProps {
  currentLevel?: LevelOut
  currentPath?: PathOut | null
  nodeX: number
  nodeY: number
  heading: number
  expanded: boolean
  onToggleExpand: () => void
  onJumpToNode: (nodeId: string) => void
  route: RouteResponse | null
  levels: LevelOut[]
}

function shortFloorLabel(level: LevelOut): string {
  if (level.kind === 'outdoor') return 'Out'
  if (level.floor === 'g') return 'G'
  if (level.floor.startsWith('f')) return level.floor.slice(1)
  return level.floor.toUpperCase()
}

export function MiniMap({
  currentLevel,
  currentPath,
  nodeX,
  nodeY,
  heading,
  expanded,
  onToggleExpand,
  onJumpToNode,
  route,
  levels,
}: MiniMapProps) {
  const currentLevelId = currentLevel?.id ?? ''
  const currentPathId = currentPath?.id ?? ''
  const pathCache = useViewerStore((s) => s.pathCache)
  const ensurePath = useViewerStore((s) => s.ensurePath)

  const [viewLevelId, setViewLevelId] = useState(currentLevelId)
  const [overview, setOverview] = useState<LevelOverview | null>(null)

  useEffect(() => {
    setViewLevelId(currentLevelId)
  }, [currentLevelId])

  const activeLevelId = expanded ? viewLevelId : currentLevelId
  const activeLevel: LevelOut | undefined = useMemo(
    () => levels.find((l) => l.id === activeLevelId) ?? currentLevel,
    [levels, activeLevelId, currentLevel],
  )

  useEffect(() => {
    if (!activeLevelId) return
    let cancelled = false
    fetchLevelOverview(activeLevelId)
      .then((ov) => {
        if (!cancelled) setOverview(ov)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [activeLevelId])

  useEffect(() => {
    if (!route) return
    for (const seg of route.segments) {
      void ensurePath(seg.path_id)
    }
  }, [route, ensurePath])

  const routePoints = useMemo(() => {
    if (!route || !activeLevelId) return null
    const pts: number[][] = []
    for (const seg of route.segments) {
      const p = pathCache.get(seg.path_id)
      if (!p || p.level_id !== activeLevelId) continue
      const step = seg.step >= 0 ? 1 : -1
      for (let i = seg.from_idx; step > 0 ? i <= seg.to_idx : i >= seg.to_idx; i += step) {
        const n = p.nodes[i]
        if (n) pts.push([n[1], n[2]])
      }
    }
    return pts.length >= 2 ? pts : null
  }, [route, pathCache, activeLevelId])

  const currentZoneLevels = useMemo(() => {
    const zone = currentLevel?.zone
    return levels
      .filter((l) => l.zone === zone || l.kind === 'outdoor')
      .sort((a, b) => b.order - a.order)
  }, [levels, currentLevel?.zone])

  const layers = useMemo(
    () => ({
      paths: overview?.paths ?? [],
      currentPathId,
      routePoints,
      places: expanded ? (overview?.places ?? []) : [],
      buildings: overview?.buildings ?? [],
      labelZoom: 0.5,
    }),
    [overview, currentPathId, routePoints, expanded],
  )

  const position: PlanMapPosition | null = useMemo(() => {
    if (!activeLevelId || activeLevelId !== currentLevelId) return null
    return {
      x: nodeX,
      y: nodeY,
      heading,
      autoPan: true,
    }
  }, [activeLevelId, currentLevelId, nodeX, nodeY, heading])

  const handleMapClick = async (px: number, py: number) => {
    if (!activeLevel) return
    try {
      const nearest = await fetchNearest(activeLevel.id, px, py, 1)
      if (nearest.length > 0) {
        onJumpToNode(nearest[0].node_id)
      }
    } catch {
      // ignore
    }
  }

  if (!activeLevel) return null

  return (
    <>
      {/* Compact non-interactive minimap (north-up; tap expands) */}
      <div
        className="relative w-[120px] h-[120px] md:w-[200px] md:h-[200px] rounded-xl overflow-hidden border border-white/25 bg-[#26323C] shadow-xl select-none"
        data-testid="minimap"
      >
        <PlanMap
          level={activeLevel}
          interactive={false}
          padding={[8, 8]}
          zoomControlPosition={false}
          showScaleBar={false}
          showNorth={false}
          layers={layers}
          position={position}
        />
        <button
          type="button"
          onClick={() => {
            setViewLevelId(currentLevelId)
            onToggleExpand()
          }}
          aria-label="Expand map"
          data-testid="minimap-expand"
          className="absolute inset-0 z-[500] bg-transparent cursor-pointer"
        />
      </div>

      {/* Expanded interactive map */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-2 md:p-6"
          data-testid="expanded-map-overlay"
        >
          <div className="relative w-full h-full max-w-5xl max-h-[88vh] bg-[#26323C] rounded-xl border border-white/20 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#26323C] border-b border-white/15 gap-2">
              <div className="text-sm font-medium text-[#EEF1F3] truncate">
                {activeLevel.name} — tap anywhere to jump
              </div>
              <button
                type="button"
                onClick={onToggleExpand}
                className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-xs text-[#EEF1F3]"
              >
                Close
              </button>
            </div>
            <div className="relative flex-1 min-h-0">
              <PlanMap
                level={activeLevel}
                interactive={true}
                padding={[24, 24]}
                zoomControlPosition="topleft"
                showScaleBar={true}
                showNorth={true}
                transitionKey={expanded}
                layers={layers}
                position={position}
                data-testid="expanded-plan-map"
                onMapClick={handleMapClick}
                onPlaceClick={(pl) => {
                  const full = overview?.places.find((p) => p.id === pl.id)
                  if (full?.node_id) {
                    onJumpToNode(full.node_id)
                  }
                }}
              />

              {/* Vertical right-edge level switcher */}
              {currentZoneLevels.length > 1 && (
                <div
                  aria-label="Level switcher"
                  data-testid="level-switcher"
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-[460] flex flex-col gap-1 rounded-lg border border-white/20 bg-[#26323C]/95 p-1 shadow-lg"
                >
                  {currentZoneLevels.map((l) => {
                    const isSelected = l.id === activeLevel.id
                    const isCurrentNodeLevel = l.id === currentLevelId
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setViewLevelId(l.id)}
                        title={l.name}
                        className={`min-w-[40px] h-9 px-2 rounded text-xs font-semibold transition-colors ${
                          isSelected
                            ? 'bg-[#8DB7AE] text-[#EEF1F3]'
                            : isCurrentNodeLevel
                              ? 'bg-white/15 text-[#EEF1F3] ring-1 ring-[#8DB7AE]'
                              : 'text-[#C9D1D8] hover:bg-white/10 hover:text-[#EEF1F3]'
                        }`}
                      >
                        {shortFloorLabel(l)}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
