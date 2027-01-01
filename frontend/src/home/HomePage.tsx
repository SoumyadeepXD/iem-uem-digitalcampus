import { Accessibility, ArrowLeft, Footprints } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  fetchBuilding,
  fetchBuildings,
  fetchExterior,
  fetchLevelOverview,
  fetchLevels,
  fetchSettings,
  type BuildingOut,
  type ExteriorVideoConfig,
  type LevelOut,
  type LevelOverview,
  type PlaceOut,
} from '../api/client'
import { PlanMap } from '../components/PlanMap'
import { PlaceSheet } from '../search/PlaceSheet'
import { SearchBar } from '../search/SearchBar'
import { useA11yStore } from '../store/useA11yStore'
import { AccessibilitySheet } from '../ui/AccessibilitySheet'
import { buildingBandColors } from '../ui/buildingColors'
import { Plate } from '../ui/Plate'
import { SignButton } from '../ui/SignButton'
import { BuildingSheet } from './BuildingSheet'
import { ExteriorPlayer } from './ExteriorPlayer'

export function HomePage() {
  const navigate = useNavigate()
  const a11y = useA11yStore()
  const [levels, setLevels] = useState<LevelOut[]>([])
  const [overview, setOverview] = useState<LevelOverview | null>(null)
  const [buildings, setBuildings] = useState<BuildingOut[]>([])
  const [exterior, setExterior] = useState<ExteriorVideoConfig | null>(null)
  const [tab, setTab] = useState<'map' | '3d'>('map')
  const [seekSec, setSeekSec] = useState<number | null>(null)

  const [selectedBuilding, setSelectedBuilding] = useState<BuildingOut | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<PlaceOut | null>(null)
  const [startNode, setStartNode] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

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
      fetchExterior().catch(() => null),
    ])
      .then(([lvls, blds, settings, ext]) => {
        if (cancelled) return
        setLevels(lvls)
        setBuildings(blds)
        setExterior(ext)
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
      setSelectedPlace(null)
      setSelectedBuilding(detail)
    } catch {
      // ignore
    }
  }

  const handleStartWalking = () => {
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
        return {
          ...b,
          color: meta?.color ?? buildingBandColors(b.id)[0],
        }
      }),
      places: overview?.places ?? [],
      labelZoom: 0.5,
    }),
    [overview, buildings],
  )

  if (loading) {
    return (
      <div className="min-h-screen bg-[#26323C] text-[#EEF1F3] flex items-center justify-center ct-body">
        Loading campus…
      </div>
    )
  }

  if (!outdoorLevel) {
    return (
      <div className="min-h-screen bg-[#26323C] text-[#EEF1F3] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="ct-display text-[28px] font-light">Campus map</h1>
        <p className="ct-body text-[16px] text-[#C9D1D8] max-w-md">
          No buildings are published yet.
        </p>
        <Link
          to="/admin"
          className="ct-display ct-focus-ring ct-target inline-flex items-center px-5 rounded-[14px] bg-[#8DB7AE] text-[#26323C] font-semibold"
        >
          Open Admin
        </Link>
      </div>
    )
  }

  return (
    <main id="map-main" className="relative w-screen h-screen bg-[#26323C] text-[#EEF1F3] overflow-hidden">
      <a
        href="#map-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[950] focus:px-4 focus:py-2 focus:rounded-[14px] focus:bg-[#26323C] focus:text-[#EEF1F3] ct-focus-ring"
      >
        Skip to content
      </a>
      <h1 className="sr-only">Campus map</h1>
      {tab === 'map' || !exterior ? (
        <PlanMap
          level={outdoorLevel}
          interactive={true}
          padding={[24, 24]}
          zoomControlPosition="bottomright"
          showScaleBar={true}
          showNorth={true}
          transitionKey={selectedBuilding?.id ?? selectedPlace?.id ?? ''}
          layers={mapLayers}
          data-testid="home-plan-map"
          onBuildingClick={(b) => void openBuilding(b.id)}
          onPlaceClick={(pl) => {
            const full = overview?.places.find((p) => p.id === pl.id)
            if (full) {
              setSelectedBuilding(null)
              setSelectedPlace(full)
            }
          }}
        />
      ) : (
        <ExteriorPlayer
          config={exterior}
          seekToSec={seekSec}
          onSelectBuilding={(id) => void openBuilding(id)}
        />
      )}

      {/* Top search bar & segmented control */}
      <header className="pointer-events-none absolute top-3 inset-x-3 z-[450] flex flex-col items-center gap-2.5">
        <div className="pointer-events-auto w-full max-w-2xl flex items-start gap-2">
          <Link
            to="/"
            aria-label="Back to the campus video"
            data-testid="back-to-video-btn"
            className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-3.5 rounded-[14px] text-[#EEF1F3] text-[14px] flex items-center gap-2 shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-[#C9D1D8]" aria-hidden="true" />
            <span className="hidden sm:inline">Back to the campus video</span>
          </Link>
          <div className="flex-1 min-w-0">
            <SearchBar
              levels={levels}
              onSelectPlace={(pl) => {
                setSelectedBuilding(null)
                setSelectedPlace(pl)
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => a11y.setSheetOpen(true)}
            data-testid="a11y-open-btn"
            aria-label="Accessibility settings"
            className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-3.5 rounded-[14px] text-[#EEF1F3] flex items-center justify-center gap-2 text-[14px] shrink-0 cursor-pointer"
          >
            <Accessibility className="w-5 h-5 text-[#8DB7AE]" aria-hidden="true" />
            <span className="hidden md:inline">Accessibility</span>
          </button>
        </div>

        {exterior && (
          <Plate
            variant="dark"
            role="tablist"
            aria-label="Home view mode"
            className="pointer-events-auto p-1 inline-flex items-center gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'map'}
              onClick={() => setTab('map')}
              className={`ct-display ct-focus-ring min-h-[40px] px-4 rounded-[12px] text-[14px] font-medium cursor-pointer ${
                tab === 'map'
                  ? 'bg-[#EEF1F3] text-[#26323C]'
                  : 'text-[#C9D1D8] hover:text-[#EEF1F3]'
              }`}
            >
              Map
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === '3d'}
              onClick={() => setTab('3d')}
              className={`ct-display ct-focus-ring min-h-[40px] px-4 rounded-[12px] text-[14px] font-medium cursor-pointer ${
                tab === '3d'
                  ? 'bg-[#EEF1F3] text-[#26323C]'
                  : 'text-[#C9D1D8] hover:text-[#EEF1F3]'
              }`}
            >
              3D view
            </button>
          </Plate>
        )}
      </header>

      {/* Start walking bottom-centre */}
      {tab === 'map' && (startNode || (overview && overview.paths.length > 0)) && !selectedBuilding && !selectedPlace && (
        <div className="pointer-events-none absolute bottom-5 inset-x-0 z-[450] flex justify-center px-4">
          <SignButton
            variant="dark"
            onClick={handleStartWalking}
            className="pointer-events-auto !border-[#8DB7AE] !border-2 px-6"
          >
            <Footprints className="w-4 h-4 text-[#8DB7AE]" aria-hidden="true" />
            <span>Start walking</span>
          </SignButton>
        </div>
      )}

      <BuildingSheet
        building={selectedBuilding}
        levels={levels}
        exterior={exterior}
        onClose={() => setSelectedBuilding(null)}
        onEnterNode={(nid) => navigate(`/v/${nid}`)}
        onWatchChapter={(tSec) => {
          setSelectedBuilding(null)
          setTab('3d')
          setSeekSec(tSec)
        }}
      />

      <PlaceSheet
        place={selectedPlace}
        levels={levels}
        onClose={() => setSelectedPlace(null)}
        onWalkHere={(nid) => navigate(`/v/${nid}`)}
        onDirections={(pl) => {
          const origin = startNode || (overview?.paths[0] ? `${overview.paths[0].id}:0000` : '')
          if (origin) {
            navigate(`/v/${origin}?dest=${encodeURIComponent(pl.id)}`)
          } else if (pl.node_id) {
            navigate(`/v/${pl.node_id}`)
          }
        }}
      />
      <AccessibilitySheet open={a11y.sheetOpen} onClose={() => a11y.setSheetOpen(false)} />
    </main>
  )
}
