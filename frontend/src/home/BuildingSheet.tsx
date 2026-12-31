import { DoorOpen, Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  fetchLevelOverview,
  type BuildingOut,
  type ExteriorVideoConfig,
  type LevelOut,
  type PlaceOut,
} from '../api/client'
import { buildingBandColors, formatFloorNumeral } from '../ui/buildingColors'
import { Sheet } from '../ui/Sheet'
import { SignButton } from '../ui/SignButton'

interface BuildingSheetProps {
  building: BuildingOut | null
  levels: LevelOut[]
  exterior: ExteriorVideoConfig | null
  onClose: () => void
  onEnterNode: (nodeId: string) => void
  onWatchChapter?: (tSec: number) => void
}

export function BuildingSheet({
  building,
  levels,
  exterior,
  onClose,
  onEnterNode,
  onWatchChapter,
}: BuildingSheetProps) {
  const [filter, setFilter] = useState('')
  const [floorFirstNode, setFloorFirstNode] = useState<Map<string, string>>(new Map())
  const [floorPlaces, setFloorPlaces] = useState<Map<string, PlaceOut[]>>(new Map())
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)

  const buildingLevels = useMemo(() => {
    if (!building) return []
    const floorIds = building.floors ?? []
    return floorIds
      .map((fid) => levels.find((l) => l.id === fid))
      .filter((l): l is LevelOut => Boolean(l))
      .sort((a, b) => a.order - b.order)
  }, [building, levels])

  useEffect(() => {
    if (!building || buildingLevels.length === 0) return
    let cancelled = false
    Promise.all(buildingLevels.map((l) => fetchLevelOverview(l.id).then((ov) => ({ id: l.id, ov }))))
      .then((res) => {
        if (cancelled) return
        const nodeMap = new Map<string, string>()
        const plMap = new Map<string, PlaceOut[]>()
        for (const { id, ov } of res) {
          if (ov.paths[0]) {
            nodeMap.set(id, `${ov.paths[0].id}:0000`)
          }
          plMap.set(id, ov.places)
        }
        setFloorFirstNode(nodeMap)
        setFloorPlaces(plMap)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [building, buildingLevels])

  if (!building) return null

  const band = building.color || buildingBandColors(building.id)[0]
  const entryNodeId =
    building.entrance_node_ids?.[0] ||
    (buildingLevels[0] ? floorFirstNode.get(buildingLevels[0].id) : undefined)
  const chapter = exterior?.chapters?.find((c) => c.building_id === building.id)
  const q = filter.trim().toLowerCase()

  return (
    <>
      <Sheet open={Boolean(building)} title={building.name} onClose={onClose} testId="building-sheet">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: band }}
              aria-hidden="true"
            />
            <span className="ct-body text-[14px] text-[#A9B6C2]">
              {buildingLevels.length} {buildingLevels.length === 1 ? 'floor' : 'floors'}
            </span>
          </div>

          {((building.gallery ?? []).length > 0 || chapter) && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {chapter && onWatchChapter && (
                <button
                  type="button"
                  onClick={() => onWatchChapter(chapter.t_sec)}
                  className="ct-focus-ring shrink-0 h-20 px-3 rounded-[8px] border border-[rgba(246,247,244,0.2)] bg-[#1D2A36] flex items-center gap-2 text-[13px] font-semibold text-[#F6F7F4] cursor-pointer hover:bg-[#253646]"
                >
                  <Play className="w-4 h-4 text-[#0FA38F]" aria-hidden="true" />
                  <span>3D exterior clip</span>
                </button>
              )}
              {(building.gallery ?? []).map((url) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setLightboxUrl(url)}
                  className="ct-focus-ring shrink-0 w-32 h-20 rounded-[8px] overflow-hidden border border-[rgba(246,247,244,0.16)] bg-black/30 cursor-pointer"
                >
                  <img src={url} alt={`${building.name} exterior`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {entryNodeId && (
            <SignButton variant="teal" className="w-full" onClick={() => onEnterNode(entryNodeId)}>
              <DoorOpen className="w-4 h-4" aria-hidden="true" />
              <span>Enter {building.name}</span>
            </SignButton>
          )}

          {buildingLevels.length > 0 && (
            <div>
              <div className="ct-display text-[14px] font-semibold text-[#F6F7F4] mb-2">
                Go to floor
              </div>
              <div className="flex flex-wrap gap-2">
                {buildingLevels.map((lvl) => {
                  const fl = formatFloorNumeral(lvl.floor, lvl.zone)
                  const target = floorFirstNode.get(lvl.id)
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      disabled={!target}
                      onClick={() => target && onEnterNode(target)}
                      className="ct-display ct-focus-ring min-h-[48px] min-w-[48px] px-3 rounded-[10px] border border-[rgba(246,247,244,0.2)] bg-[#1D2A36] text-[#F6F7F4] text-[15px] font-bold hover:bg-[#253646] disabled:opacity-40 cursor-pointer"
                    >
                      {fl.numeral}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <div className="ct-display text-[14px] font-semibold text-[#F6F7F4]">Places inside</div>
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter rooms or labs"
              aria-label="Filter places in building"
              className="ct-body w-full min-h-[44px] rounded-[8px] border border-[rgba(246,247,244,0.2)] bg-[#16202A] px-3 text-[14px] text-[#F6F7F4] placeholder:text-[#A9B6C2]"
            />

            <div className="space-y-3">
              {buildingLevels.map((lvl) => {
                const fl = formatFloorNumeral(lvl.floor, lvl.zone)
                const list = (floorPlaces.get(lvl.id) ?? []).filter(
                  (pl) => !q || pl.name.toLowerCase().includes(q) || (pl.category ?? '').toLowerCase().includes(q),
                )
                if (list.length === 0) return null
                return (
                  <div key={lvl.id} className="space-y-1">
                    <div className="ct-display text-[13px] font-semibold text-[#A9B6C2]">
                      Floor {fl.numeral}
                    </div>
                    <div className="divide-y divide-[rgba(246,247,244,0.12)] rounded-[8px] border border-[rgba(246,247,244,0.12)]">
                      {list.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          disabled={!pl.node_id}
                          onClick={() => pl.node_id && onEnterNode(pl.node_id)}
                          className="ct-focus-ring w-full text-left px-3 py-2.5 min-h-[48px] flex items-center justify-between gap-2 hover:bg-white/5 cursor-pointer"
                        >
                          <span className="ct-body text-[14px] text-[#F6F7F4] truncate">{pl.name}</span>
                          {pl.category && (
                            <span className="text-[12px] text-[#A9B6C2] shrink-0">{pl.category}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </Sheet>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[800] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img src={lightboxUrl} alt={building.name} className="max-w-full max-h-full rounded-[10px]" />
        </div>
      )}
    </>
  )
}
