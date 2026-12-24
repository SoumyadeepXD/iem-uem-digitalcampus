import L from 'leaflet'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  fetchLevelOverview,
  type BuildingOut,
  type LevelOverview,
  type PlaceOut,
} from '../api/client'
import { SearchPanel } from '../components/SearchPanel'
import { fromLatLng, toLatLng, unitScale } from '../lib/geo'
import { useViewerStore } from '../store/useViewerStore'

const CATEGORY_ICON: Record<string, string> = {
  lab: '🔬',
  hall: '🏛',
  building: '🏢',
  entrance: '🚪',
  landmark: '📍',
  food: '☕',
  study: '📚',
}

export function HomePage() {
  const navigate = useNavigate()
  const { levels, startNode, loadInit } = useViewerStore()
  const [overview, setOverview] = useState<LevelOverview | null>(null)
  const [allPlaces, setAllPlaces] = useState<PlaceOut[]>([])
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingOut | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [cursorGeo, setCursorGeo] = useState<{ lat: number; lon: number } | null>(null)
  const [zoomLevel, setZoomLevel] = useState(0)

  const mapDivRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const overlayRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    void loadInit()
  }, [loadInit])

  const outdoor = useMemo(
    () => levels.find((l) => l.kind === 'outdoor') ?? levels[0],
    [levels],
  )

  useEffect(() => {
    if (!outdoor) return
    let cancelled = false
    fetchLevelOverview(outdoor.id)
      .then((ov) => {
        if (!cancelled) setOverview(ov)
      })
      .catch(() => undefined)

    // Also gather places across all levels for building cards
    Promise.all(levels.map((l) => fetchLevelOverview(l.id).catch(() => null)))
      .then((all) => {
        if (cancelled) return
        const merged: PlaceOut[] = []
        for (const item of all) {
          if (item) merged.push(...item.places)
        }
        setAllPlaces(merged)
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [outdoor?.id, levels])

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapDivRef.current || !outdoor?.plan_url) return
    if (mapRef.current) {
      mapRef.current.remove()
      mapRef.current = null
    }

    const map = L.map(mapDivRef.current, {
      crs: L.CRS.Simple,
      attributionControl: false,
      minZoom: -3,
      maxZoom: outdoor.tiles ? outdoor.tiles.max_zoom + 2 : 3,
    })

    const scale = unitScale(outdoor)
    const bounds: L.LatLngBoundsExpression = [
      [-outdoor.plan_h / scale, 0],
      [0, outdoor.plan_w / scale],
    ]

    if (outdoor.tiles) {
      const Z = outdoor.tiles.max_zoom
      L.tileLayer(outdoor.tiles.url_template, {
        minZoom: 0,
        maxNativeZoom: Z,
        maxZoom: Z + 2,
        noWrap: true,
        bounds,
      }).addTo(map)
    } else {
      L.imageOverlay(outdoor.plan_url, bounds).addTo(map)
    }

    map.fitBounds(bounds)
    setZoomLevel(map.getZoom())

    map.on('zoomend', () => {
      setZoomLevel(map.getZoom())
    })

    if (outdoor.georef && outdoor.georef.length === 6) {
      const [a, b, c, d, e, f] = outdoor.georef
      map.on('mousemove', (ev: L.LeafletMouseEvent) => {
        const [px, py] = fromLatLng(outdoor, ev.latlng.lat, ev.latlng.lng)
        setCursorGeo({
          lat: a * px + b * py + c,
          lon: d * px + e * py + f,
        })
      })
    }

    overlayRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [outdoor?.id, outdoor?.plan_url, outdoor?.tiles?.max_zoom])

  // Render buildings, paths, and place pins
  useEffect(() => {
    const grp = overlayRef.current
    if (!grp || !outdoor || !overview) return
    grp.clearLayers()

    for (const p of overview.paths) {
      if (p.polyline.length < 2) continue
      L.polyline(
        p.polyline.map((pt) => toLatLng(outdoor, pt[0], pt[1])),
        { color: '#94a3b8', weight: 2.5, opacity: 0.45 },
      ).addTo(grp)
    }

    for (const b of overview.buildings) {
      if (b.polygon.length < 3) continue
      const poly = L.polygon(
        b.polygon.map((pt) => toLatLng(outdoor, pt[0], pt[1])),
        {
          color: selectedBuilding?.id === b.id ? '#38bdf8' : '#e2e8f0',
          weight: selectedBuilding?.id === b.id ? 3 : 2,
          fillColor: '#38bdf8',
          fillOpacity: selectedBuilding?.id === b.id ? 0.35 : 0.18,
        },
      )
      poly.on('mouseover', () => poly.setStyle({ fillOpacity: 0.35, weight: 3 }))
      poly.on('mouseout', () =>
        poly.setStyle({
          fillOpacity: selectedBuilding?.id === b.id ? 0.35 : 0.18,
          weight: selectedBuilding?.id === b.id ? 3 : 2,
        }),
      )
      poly.on('click', () => setSelectedBuilding(b))
      poly.bindTooltip(b.name, { sticky: true })
      poly.addTo(grp)
    }

    const collapseToDots = zoomLevel < (outdoor.tiles ? Math.max(1, outdoor.tiles.max_zoom - 2) : -1)
    for (const pl of overview.places) {
      const ll = toLatLng(outdoor, pl.x, pl.y)
      if (collapseToDots) {
        L.circleMarker(ll, {
          radius: 4,
          color: '#fff',
          weight: 1,
          fillColor: '#f59e0b',
          fillOpacity: 0.95,
        })
          .bindTooltip(pl.name)
          .on('click', () => {
            if (pl.node_id) navigate(`/v/${encodeURIComponent(pl.node_id)}`)
          })
          .addTo(grp)
      } else {
        const iconChar = CATEGORY_ICON[pl.category] ?? '📍'
        const icon = L.divIcon({
          className: '',
          html: `<div style="padding:2px 6px;border-radius:9999px;background:rgba(15,23,42,0.9);border:1px solid rgba(255,255,255,0.25);color:#fff;font-size:11px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.4);">${iconChar} ${pl.name}</div>`,
          iconAnchor: [16, 12],
        })
        L.marker(ll, { icon })
          .on('click', () => {
            if (pl.node_id) navigate(`/v/${encodeURIComponent(pl.node_id)}`)
          })
          .addTo(grp)
      }
    }
  }, [outdoor, overview, selectedBuilding?.id, zoomLevel, navigate])

  const entryNode = startNode ?? 'outdoor_na_path01:0000'
  const buildingPlaces = selectedBuilding
    ? allPlaces.filter((pl) => (selectedBuilding.floors ?? []).includes(pl.level_id))
    : []

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-neutral-950 text-neutral-100">
      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-center justify-between gap-2 p-3">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-neutral-900/90 border border-white/15 px-3.5 py-2 shadow-lg backdrop-blur-sm">
          <span className="font-bold text-sm sm:text-base text-white">CampusTwin</span>
          <Link to="/admin" className="text-xs text-neutral-400 hover:text-sky-300 ml-1">
            Admin
          </Link>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className="px-3 py-2 rounded-xl bg-neutral-900/90 hover:bg-neutral-800 border border-white/15 text-xs sm:text-sm shadow-lg backdrop-blur-sm"
          >
            Search
          </button>
          <button
            type="button"
            onClick={() => navigate(`/v/${encodeURIComponent(entryNode)}`)}
            className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs sm:text-sm font-medium text-white shadow-lg"
          >
            Start walking
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="absolute top-16 right-3 z-[600]">
          <SearchPanel
            levels={levels}
            canNavigate={false}
            onGoToNode={(id) => navigate(`/v/${encodeURIComponent(id)}`)}
            onNavigateToPlace={() => undefined}
            onClose={() => setSearchOpen(false)}
          />
        </div>
      )}

      {/* Map or empty state */}
      {outdoor?.plan_url ? (
        <div ref={mapDivRef} className="w-full h-full bg-neutral-950" />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
          <h1 className="text-2xl font-bold">CampusTwin</h1>
          <p className="text-sm text-neutral-400">
            No campus map published yet. Seed fixtures or open Admin to upload plans.
          </p>
          <Link
            to="/admin"
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-sm text-white"
          >
            Open Admin
          </Link>
        </div>
      )}

      {/* Optional georef cursor readout */}
      {cursorGeo && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-lg bg-neutral-900/85 border border-white/10 px-2.5 py-1 text-[11px] text-neutral-300 font-mono">
          {cursorGeo.lat.toFixed(6)}, {cursorGeo.lon.toFixed(6)}
        </div>
      )}

      {/* Building card */}
      {selectedBuilding && (
        <div
          className="absolute bottom-3 right-3 left-3 sm:left-auto sm:w-96 z-[600] rounded-2xl bg-neutral-900/95 border border-white/15 p-4 shadow-2xl backdrop-blur-md space-y-3"
          role="dialog"
          aria-label={selectedBuilding.name}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">{selectedBuilding.name}</h2>
              <p className="text-xs text-neutral-400">
                Floors:{' '}
                {(selectedBuilding.floors ?? [])
                  .map((fid) => levels.find((l) => l.id === fid)?.name ?? fid)
                  .join(', ') || 'None'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBuilding(null)}
              aria-label="Close building card"
              className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-xs"
            >
              ✕
            </button>
          </div>

          {buildingPlaces.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] uppercase tracking-wider text-neutral-400">Places inside</div>
              <div className="flex flex-wrap gap-1.5">
                {buildingPlaces.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      if (pl.node_id) navigate(`/v/${encodeURIComponent(pl.node_id)}`)
                    }}
                    className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-sky-300"
                  >
                    {pl.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(selectedBuilding.gallery ?? []).length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {(selectedBuilding.gallery ?? []).map((url, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setLightboxUrl(url)}
                  className="shrink-0 rounded-lg overflow-hidden border border-white/15 hover:border-sky-400"
                >
                  <img
                    src={url}
                    alt={`${selectedBuilding.name} still ${idx + 1}`}
                    className="w-24 h-16 object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {(selectedBuilding.entrance_node_ids ?? []).length > 0 && (
            <button
              type="button"
              onClick={() => {
                const target = selectedBuilding.entrance_node_ids![0]
                navigate(`/v/${encodeURIComponent(target)}`)
              }}
              className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-sm font-medium text-white transition"
            >
              Enter
            </button>
          )}
        </div>
      )}

      {/* Gallery lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[700] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="Building gallery preview"
            className="max-w-full max-h-full rounded-xl shadow-2xl"
          />
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close lightbox"
            className="absolute top-4 right-4 px-3 py-1.5 rounded-lg bg-neutral-800 text-white text-sm"
          >
            Close
          </button>
        </div>
      )}
    </div>
  )
}
