import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  fetchBuilding,
  fetchBuildings,
  fetchLevelOverview,
  fetchLevels,
  fetchSettings,
  type BuildingOut,
  type LevelOut,
  type LevelOverview,
} from '../api/client'
import { PlanMap } from '../components/PlanMap'
import { SearchPanel } from '../components/SearchPanel'

export function HomePage() {
  const navigate = useNavigate()
  const [levels, setLevels] = useState<LevelOut[]>([])
  const [overview, setOverview] = useState<LevelOverview | null>(null)
  const [buildings, setBuildings] = useState<BuildingOut[]>([])
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingOut | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [startNode, setStartNode] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [georefCoord] = useState<string | null>(null)

  const outdoorLevel = useMemo(
    () => levels.find((l) => l.kind === 'outdoor') ?? levels[0] ?? null,
    [levels],
  )

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetchLevels(),
      fetchBuildings(),
      fetchSettings().catch(() => null),
    ])
      .then(([lvls, blds, settings]) => {
        if (cancelled) return
        setLevels(lvls)
        setBuildings(blds)
        if (settings?.start_node) setStartNode(settings.start_node)
        const outdoor = lvls.find((l) => l.kind === 'outdoor') ?? lvls[0]
        if (outdoor) {
          return fetchLevelOverview(outdoor.id).then((ov) => {
            if (!cancelled) setOverview(ov)
          })
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const openBuilding = async (id: string) => {
    try {
      const detail = await fetchBuilding(id)
      setSelectedBuilding(detail)
    } catch {
      // ignore
    }
  }

  const handleStartWalking = async () => {
    if (startNode) {
      navigate(`/v/${startNode}`)
      return
    }
    const firstPath = overview?.paths[0]
    if (firstPath) {
      navigate(`/v/${firstPath.id}:0000`)
    }
  }

  const mapLayers = useMemo(
    () => ({
      paths: overview?.paths ?? [],
      buildings: (overview?.buildings ?? []).map((b) => {
        const meta = buildings.find((x) => x.id === b.id)
        return { ...b, color: meta?.color ?? (b as { color?: string | null }).color ?? '#0FA38F' }
      }),
      places: overview?.places ?? [],
      labelZoom: 0.5,
    }),
    [overview, buildings],
  )

  if (loading) {
    return (
      <div className="min-h-screen bg-[#1D2A36] text-[#F6F7F4] flex items-center justify-center">
        Loading campus…
      </div>
    )
  }

  if (!outdoorLevel) {
    return (
      <div className="min-h-screen bg-[#1D2A36] text-[#F6F7F4] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-bold">CampusTwin</h1>
        <p className="text-[#A9B6C2] max-w-md">
          No published levels yet. Sign in to the Admin tool to upload plans, calibrate scale, and publish paths.
        </p>
        <Link
          to="/admin"
          className="px-4 py-2 rounded-lg bg-[#0FA38F] hover:opacity-90 text-sm font-medium text-[#F6F7F4]"
        >
          Open Admin
        </Link>
      </div>
    )
  }

  return (
    <div className="relative w-screen h-screen bg-[#1D2A36] text-[#F6F7F4] overflow-hidden">
      <PlanMap
        level={outdoorLevel}
        interactive={true}
        padding={[24, 24]}
        zoomControlPosition="bottomright"
        showScaleBar={true}
        showNorth={true}
        transitionKey={selectedBuilding?.id ?? ''}
        layers={mapLayers}
        data-testid="home-plan-map"
        onBuildingClick={(b) => void openBuilding(b.id)}
        onPlaceClick={(pl) => {
          const full = overview?.places.find((p) => p.id === pl.id)
          if (full) navigate(`/v/${full.node_id}`)
        }}
      />

      {/* Top HUD */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-[450] flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-[#1D2A36]/95 border border-white/15 px-3 py-2 shadow-lg">
          <span className="font-bold text-sm">CampusTwin</span>
          <Link to="/admin" className="text-xs text-[#A9B6C2] hover:text-[#F6F7F4] ml-2">
            Admin
          </Link>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="rounded-lg bg-[#1D2A36]/95 hover:bg-[#243442] border border-white/15 px-3 py-2 text-xs font-medium shadow-lg"
          >
            Search
          </button>
          {(startNode || (overview && overview.paths.length > 0)) && (
            <button
              type="button"
              onClick={handleStartWalking}
              className="rounded-lg bg-[#0FA38F] hover:opacity-90 border border-[#0FA38F] px-3 py-2 text-xs font-semibold shadow-lg text-[#F6F7F4]"
            >
              Start walking
            </button>
          )}
        </div>
      </div>

      {/* Georef readout */}
      {georefCoord && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[450] rounded bg-[#1D2A36]/90 border border-white/15 px-2.5 py-1 text-[11px] font-mono text-[#A9B6C2]">
          {georefCoord}
        </div>
      )}

      {/* Building card */}
      {selectedBuilding && (
        <div className="fixed inset-x-3 bottom-3 md:inset-auto md:right-4 md:top-16 md:w-96 z-40 rounded-xl bg-[#1D2A36] border border-white/20 p-4 shadow-2xl max-h-[75vh] overflow-y-auto">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">{selectedBuilding.name}</h2>
              <p className="text-xs text-[#A9B6C2]">
                Floors: {(selectedBuilding.floors ?? []).join(', ') || '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBuilding(null)}
              className="text-xs text-[#A9B6C2] hover:text-[#F6F7F4] px-2 py-1"
            >
              Close
            </button>
          </div>

          {(selectedBuilding.gallery ?? []).length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(selectedBuilding.gallery ?? []).map((url: string) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setLightboxUrl(url)}
                  className="aspect-video rounded overflow-hidden border border-white/15 bg-neutral-800"
                >
                  <img src={url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {(selectedBuilding.entrance_node_ids ?? []).length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => navigate(`/v/${selectedBuilding.entrance_node_ids![0]}`)}
                className="w-full py-2.5 rounded-lg bg-[#0FA38F] hover:opacity-90 text-sm font-semibold text-[#F6F7F4]"
              >
                Enter {selectedBuilding.name}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img src={lightboxUrl} alt="" className="max-w-full max-h-full rounded-lg shadow-2xl" />
        </div>
      )}

      {searchOpen && (
        <SearchPanel
          levels={levels}
          canNavigate={false}
          onClose={() => setSearchOpen(false)}
          onGoToNode={(nid) => {
            setSearchOpen(false)
            navigate(`/v/${nid}`)
          }}
          onNavigateToPlace={(pl) => {
            setSearchOpen(false)
            if (pl.node_id) navigate(`/v/${pl.node_id}`)
          }}
        />
      )}
    </div>
  )
}
