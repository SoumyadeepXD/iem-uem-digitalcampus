import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import {
  fetchLevelOverview,
  fetchNearest,
  type LevelOut,
  type LevelOverview,
  type PathOut,
  type RouteResponse,
} from '../api/client'
import { fromLatLng, toLatLng, unitScale } from '../lib/geo'
import { useViewerStore } from '../store/useViewerStore'

interface MiniMapProps {
  currentLevel: LevelOut | undefined
  currentPath: PathOut
  nodeX: number
  nodeY: number
  heading: number
  expanded: boolean
  onToggleExpand: () => void
  onJumpToNode: (nodeId: string) => void
  route: RouteResponse | null
  levels: LevelOut[]
}

function coneSvgHtml(rotationDeg: number): string {
  return `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;transform:rotate(${rotationDeg}deg);">
    <svg viewBox="0 0 28 28" width="28" height="28">
      <path d="M14 14 L5 3 A13 13 0 0 1 23 3 Z" fill="rgba(56,189,248,0.38)" />
      <circle cx="14" cy="14" r="5" fill="#38bdf8" stroke="#ffffff" stroke-width="2" />
    </svg>
  </div>`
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
}: MiniMapProps) {
  const { minimapMode, setMinimapMode, pathCache, ensurePath } = useViewerStore()
  const [viewedLevelId, setViewedLevelId] = useState<string | undefined>(currentLevel?.id)
  const [overview, setOverview] = useState<LevelOverview | null>(null)
  const [routePoints, setRoutePoints] = useState<[number, number][]>([])

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const baseLayerRef = useRef<L.Layer | null>(null)
  const pathsLayerRef = useRef<L.LayerGroup | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const placesLayerRef = useRef<L.LayerGroup | null>(null)
  const markerRef = useRef<L.Marker | null>(null)

  const levels = useViewerStore((s) => s.levels)

  // Auto-switch level when current node's level changes
  useEffect(() => {
    if (currentLevel?.id) {
      setViewedLevelId(currentLevel.id)
    }
  }, [currentLevel?.id])

  const activeLevel = levels.find((l) => l.id === viewedLevelId) ?? currentLevel

  // Fetch overview for activeLevel
  useEffect(() => {
    if (!activeLevel) return
    let cancelled = false
    fetchLevelOverview(activeLevel.id)
      .then((ov) => {
        if (!cancelled) setOverview(ov)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [activeLevel?.id])

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return
    const map = L.map(mapContainerRef.current, {
      crs: L.CRS.Simple,
      attributionControl: false,
      zoomControl: false,
      minZoom: -3,
      maxZoom: 4,
    })
    pathsLayerRef.current = L.layerGroup().addTo(map)
    routeLayerRef.current = L.layerGroup().addTo(map)
    placesLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      baseLayerRef.current = null
      markerRef.current = null
    }
  }, [])

  // Resize Leaflet when expanded toggles
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const timer = window.setTimeout(() => {
      map.invalidateSize()
      if (activeLevel) {
        const ll = toLatLng(activeLevel, nodeX, nodeY)
        map.setView(ll, expanded ? 0 : -1, { animate: false })
      }
    }, 50)
    return () => window.clearTimeout(timer)
  }, [expanded])

  // Render base plan layer when activeLevel changes
  useEffect(() => {
    const map = mapRef.current
    if (!map || !activeLevel) return

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current)
      baseLayerRef.current = null
    }

    const w = activeLevel.plan_w
    const h = activeLevel.plan_h
    const scale = unitScale(activeLevel)
    const bounds: L.LatLngBoundsExpression = [
      [-h / scale, 0],
      [0, w / scale],
    ]

    if (activeLevel.tiles) {
      const Z = activeLevel.tiles.max_zoom
      map.options.maxZoom = Z + 2
      baseLayerRef.current = L.tileLayer(activeLevel.tiles.url_template, {
        minZoom: 0,
        maxNativeZoom: Z,
        maxZoom: Z + 2,
        noWrap: true,
        bounds,
      }).addTo(map)
      map.fitBounds(bounds)
    } else if (activeLevel.plan_url) {
      map.options.maxZoom = 3
      baseLayerRef.current = L.imageOverlay(activeLevel.plan_url, bounds).addTo(map)
      map.fitBounds(bounds)
    }
  }, [activeLevel?.id, activeLevel?.plan_url, activeLevel?.tiles?.max_zoom])

  // Render paths & places
  useEffect(() => {
    const pathsGroup = pathsLayerRef.current
    const placesGroup = placesLayerRef.current
    if (!pathsGroup || !placesGroup || !activeLevel || !overview) return

    pathsGroup.clearLayers()
    for (const p of overview.paths) {
      const isCurrent = p.id === currentPath.id
      const latlngs = p.polyline.map((pt) => toLatLng(activeLevel, pt[0], pt[1]))
      L.polyline(latlngs, {
        color: isCurrent ? '#38bdf8' : '#94a3b8',
        weight: isCurrent ? 3.5 : 2,
        opacity: isCurrent ? 0.95 : 0.45,
      }).addTo(pathsGroup)
    }

    placesGroup.clearLayers()
    if (expanded) {
      for (const pl of overview.places) {
        const ll = toLatLng(activeLevel, pl.x, pl.y)
        L.circleMarker(ll, {
          radius: 5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: '#f59e0b',
          fillOpacity: 0.95,
        })
          .bindTooltip(pl.name, { direction: 'top' })
          .on('click', () => {
            if (pl.node_id) onJumpToNode(pl.node_id)
          })
          .addTo(placesGroup)
      }
    }
  }, [activeLevel, overview, currentPath.id, expanded, onJumpToNode])

  // Build route polyline coordinates for activeLevel
  useEffect(() => {
    if (!route || !activeLevel) {
      setRoutePoints([])
      return
    }
    let cancelled = false
    const build = async () => {
      const pts: [number, number][] = []
      for (const seg of route.segments) {
        const p = pathCache.get(seg.path_id) ?? (await ensurePath(seg.path_id).catch(() => null))
        if (!p || p.level_id !== activeLevel.id) continue
        const lo = Math.min(seg.from_idx, seg.to_idx)
        const hi = Math.max(seg.from_idx, seg.to_idx)
        for (let i = seg.from_idx; seg.step > 0 ? i <= hi : i >= lo; i += seg.step) {
          const n = p.nodes[i]
          if (n) pts.push([Number(n[1]), Number(n[2])])
        }
      }
      if (!cancelled) setRoutePoints(pts)
    }
    void build()
    return () => {
      cancelled = true
    }
  }, [route, activeLevel?.id, pathCache, ensurePath])

  // Render route polyline
  useEffect(() => {
    const grp = routeLayerRef.current
    if (!grp || !activeLevel) return
    grp.clearLayers()
    if (routePoints.length >= 2) {
      const latlngs = routePoints.map((pt) => toLatLng(activeLevel, pt[0], pt[1]))
      L.polyline(latlngs, {
        color: '#22c55e',
        weight: 4,
        opacity: 0.9,
        dashArray: '6 4',
      }).addTo(grp)
    }
  }, [routePoints, activeLevel])

  // Update position marker & cone
  useEffect(() => {
    const map = mapRef.current
    if (!map || !activeLevel || activeLevel.id !== currentLevel?.id) {
      if (markerRef.current && map) {
        map.removeLayer(markerRef.current)
        markerRef.current = null
      }
      return
    }

    const ll = toLatLng(activeLevel, nodeX, nodeY)
    const coneRot = minimapMode === 'heading_up' && !expanded ? 0 : heading
    const icon = L.divIcon({
      className: '',
      html: coneSvgHtml(coneRot),
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    })

    if (!markerRef.current) {
      markerRef.current = L.marker(ll, { icon, interactive: false }).addTo(map)
    } else {
      markerRef.current.setLatLng(ll)
      markerRef.current.setIcon(icon)
    }

    if (!expanded) {
      const innerBounds = map.getBounds().pad(-0.2)
      if (!innerBounds.contains(ll)) {
        map.panTo(ll, { animate: false })
      }
    }
  }, [activeLevel, currentLevel?.id, nodeX, nodeY, heading, minimapMode, expanded])

  // Click-to-teleport in expanded mode
  useEffect(() => {
    const map = mapRef.current
    if (!map || !expanded || !activeLevel) return
    const handler = async (e: L.LeafletMouseEvent) => {
      const [px, py] = fromLatLng(activeLevel, e.latlng.lat, e.latlng.lng)
      try {
        const nearest = await fetchNearest(activeLevel.id, px, py, 1)
        if (nearest.length > 0) {
          onJumpToNode(nearest[0].node_id)
        }
      } catch {
        // ignore if no node near click
      }
    }
    map.on('click', handler)
    return () => {
      map.off('click', handler)
    }
  }, [expanded, activeLevel, onJumpToNode])

  const rotateWrapperDeg = !expanded && minimapMode === 'heading_up' ? -heading : 0
  const switcherLevels = levels.filter(
    (l) => l.kind === 'outdoor' || l.zone === currentLevel?.zone,
  )

  return (
    <div
      className={
        expanded
          ? 'fixed inset-3 sm:inset-8 z-40 rounded-2xl overflow-hidden bg-neutral-900 border border-white/20 shadow-2xl flex flex-col'
          : 'absolute bottom-3 left-3 z-30 w-[120px] h-[120px] sm:w-[200px] sm:h-[200px] rounded-2xl overflow-hidden bg-neutral-900/90 border border-white/20 shadow-xl'
      }
    >
      {expanded && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-neutral-950/90 border-b border-white/10 text-xs text-neutral-200">
          <span className="font-medium truncate">
            {activeLevel?.name ?? 'Map'} — click anywhere to jump
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setMinimapMode(minimapMode === 'heading_up' ? 'north_up' : 'heading_up')
              }
              className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
            >
              {minimapMode === 'heading_up' ? 'Heading Up' : 'North Up'}
            </button>
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label="Close map"
              className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-white font-medium"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <div className="relative flex-1 w-full h-full overflow-hidden">
        {expanded && switcherLevels.length > 1 && (
          <div
            className="absolute top-3 left-3 z-[600] flex flex-wrap gap-1.5"
            role="group"
            aria-label="Level switcher"
          >
            {switcherLevels.map((lvl) => {
              const isSelected = lvl.id === activeLevel?.id
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setViewedLevelId(lvl.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium shadow border transition ${
                    isSelected
                      ? 'bg-sky-600 text-white border-sky-400'
                      : 'bg-neutral-900/90 text-neutral-200 border-white/15 hover:bg-neutral-800'
                  }`}
                >
                  {lvl.kind === 'outdoor' ? 'Outdoor' : lvl.floor.toUpperCase()}
                </button>
              )
            })}
          </div>
        )}

        <div
          ref={mapContainerRef}
          className="w-full h-full bg-neutral-900"
          style={
            rotateWrapperDeg !== 0
              ? { transform: `rotate(${rotateWrapperDeg}deg) scale(1.42)` }
              : undefined
          }
        />

        {!expanded && (
          <button
            type="button"
            onClick={onToggleExpand}
            aria-label="Expand map"
            className="absolute inset-0 z-[500] bg-transparent cursor-pointer"
          />
        )}
      </div>
    </div>
  )
}
