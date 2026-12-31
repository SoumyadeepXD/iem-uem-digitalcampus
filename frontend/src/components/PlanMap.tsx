import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import type { LevelOut } from '../api/client'
import { fromLatLng, toLatLng, unitScale } from '../lib/geo'

const TRANSPARENT_1X1_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

export interface PlanMapPath {
  id: string
  polyline: number[][]
  label_start?: string
  label_end?: string
}

export interface PlanMapPlace {
  id: string
  name: string
  category?: string
  x: number
  y: number
}

export interface PlanMapBuilding {
  id: string
  name: string
  polygon: number[][]
  color?: string | null
}

export interface PlanMapLayers {
  paths?: PlanMapPath[]
  currentPathId?: string | null
  routePoints?: number[][] | null
  places?: PlanMapPlace[]
  buildings?: PlanMapBuilding[]
  labelZoom?: number
}

export interface PlanMapPosition {
  x: number
  y: number
  heading: number
  autoPan?: boolean
}

export interface CustomLayerContext {
  map: L.Map
  layer: L.LayerGroup
  canvas: L.Canvas
  level: LevelOut
}

export interface PlanMapProps {
  level: LevelOut
  interactive?: boolean
  padding?: [number, number]
  zoomControlPosition?: L.ControlPosition | false
  layers?: PlanMapLayers
  position?: PlanMapPosition | null
  showScaleBar?: boolean
  showNorth?: boolean
  transitionKey?: string | number | boolean
  className?: string
  'data-testid'?: string
  onMapClick?: (px: number, py: number, e: L.LeafletMouseEvent) => void
  onNodePick?: (px: number, py: number) => void
  onPlaceClick?: (place: PlanMapPlace) => void
  onBuildingClick?: (building: PlanMapBuilding) => void
  onCustomLayerUpdate?: (ctx: CustomLayerContext) => void
  onMapReady?: (map: L.Map) => void
}

function niceMeters(rawMeters: number): number {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000]
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i] <= rawMeters) return steps[i]
  }
  return 1
}

function formatScaleLabel(m: number): string {
  return m >= 1000 ? `${m / 1000} km` : `${m} m`
}

function PlanMapInner({
  level,
  interactive = true,
  padding = [20, 20],
  zoomControlPosition = 'bottomright',
  layers,
  position,
  showScaleBar = interactive,
  showNorth = interactive,
  transitionKey,
  className = 'w-full h-full',
  'data-testid': testId,
  onMapClick,
  onNodePick,
  onPlaceClick,
  onBuildingClick,
  onCustomLayerUpdate,
  onMapReady,
}: PlanMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const canvasRef = useRef<L.Canvas | null>(null)
  const baseLayersRef = useRef<L.LayerGroup | null>(null)
  const placeLabelsRef = useRef<L.LayerGroup | null>(null)
  const customLayerRef = useRef<L.LayerGroup | null>(null)
  const posMarkerRef = useRef<L.Marker | null>(null)
  const fittedRef = useRef(false)
  const [scaleInfo, setScaleInfo] = useState<{ widthPx: number; label: string } | null>(null)

  const onMapClickRef = useRef(onMapClick)
  onMapClickRef.current = onMapClick
  const onNodePickRef = useRef(onNodePick)
  onNodePickRef.current = onNodePick
  const onPlaceClickRef = useRef(onPlaceClick)
  onPlaceClickRef.current = onPlaceClick
  const onBuildingClickRef = useRef(onBuildingClick)
  onBuildingClickRef.current = onBuildingClick
  const onMapReadyRef = useRef(onMapReady)
  onMapReadyRef.current = onMapReady

  // Initialize Leaflet map once per level (key={level.id} in outer PlanMap)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const scale = unitScale(level)
    const bounds = L.latLngBounds([-level.plan_h / scale, 0], [0, level.plan_w / scale])
    const canvas = L.canvas({ padding: 0.5 })
    canvasRef.current = canvas

    const map = L.map(el, {
      crs: L.CRS.Simple,
      preferCanvas: true,
      renderer: canvas,
      minZoom: level.tiles ? 0 : -4,
      maxZoom: level.tiles ? level.tiles.max_zoom + 2 : 4,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      attributionControl: false,
      zoomControl: false,
      dragging: interactive,
      touchZoom: interactive,
      scrollWheelZoom: interactive,
      doubleClickZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
    })

    if (interactive && zoomControlPosition) {
      L.control.zoom({ position: zoomControlPosition }).addTo(map)
    }

    if (level.tiles) {
      L.tileLayer(level.tiles.url_template, {
        minZoom: 0,
        maxNativeZoom: level.tiles.max_zoom,
        maxZoom: level.tiles.max_zoom + 2,
        noWrap: true,
        bounds,
        errorTileUrl: TRANSPARENT_1X1_PNG,
      }).addTo(map)
    } else if (level.plan_url) {
      L.imageOverlay(level.plan_url, bounds).addTo(map)
    }

    const baseGroup = L.layerGroup().addTo(map)
    const placeLabelsGroup = L.layerGroup().addTo(map)
    const customGroup = L.layerGroup().addTo(map)
    baseLayersRef.current = baseGroup
    placeLabelsRef.current = placeLabelsGroup
    customLayerRef.current = customGroup
    mapRef.current = map
    ;(el as unknown as { __leafletMap?: L.Map }).__leafletMap = map
    fittedRef.current = false

    const tryInitialFit = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        map.invalidateSize({ pan: false })
        if (!fittedRef.current) {
          fittedRef.current = true
          map.fitBounds(bounds, { padding, animate: false })
        }
      }
    }

    tryInitialFit()

    const updateScale = () => {
      if (!showScaleBar || level.m_per_px == null) {
        setScaleInfo(null)
        return
      }
      const p1 = map.containerPointToLatLng([0, 0])
      const p2 = map.containerPointToLatLng([100, 0])
      const [x1] = fromLatLng(level, p1.lat, p1.lng)
      const [x2] = fromLatLng(level, p2.lat, p2.lng)
      const pxPer100ScreenPx = Math.abs(x2 - x1)
      const metersPer100ScreenPx = pxPer100ScreenPx * level.m_per_px
      if (!Number.isFinite(metersPer100ScreenPx) || metersPer100ScreenPx <= 0) {
        setScaleInfo(null)
        return
      }
      const targetMeters = niceMeters(metersPer100ScreenPx)
      const widthPx = Math.round((targetMeters / metersPer100ScreenPx) * 100)
      setScaleInfo({ widthPx: Math.max(24, Math.min(140, widthPx)), label: formatScaleLabel(targetMeters) })
    }

    updateScale()
    map.on('zoomend moveend resize', updateScale)

    const handleClick = (e: L.LeafletMouseEvent) => {
      const [px, py] = fromLatLng(level, e.latlng.lat, e.latlng.lng)
      onMapClickRef.current?.(px, py, e)
      onNodePickRef.current?.(px, py)
    }
    if (interactive) {
      map.on('click', handleClick)
    }

    const ro = new ResizeObserver(() => {
      tryInitialFit()
      updateScale()
    })
    ro.observe(el)

    const handleTransitionEnd = () => {
      map.invalidateSize({ pan: false })
      updateScale()
    }
    el.addEventListener('transitionend', handleTransitionEnd)

    onMapReadyRef.current?.(map)

    return () => {
      ro.disconnect()
      el.removeEventListener('transitionend', handleTransitionEnd)
      map.off('zoomend moveend resize', updateScale)
      if (interactive) map.off('click', handleClick)
      baseGroup.clearLayers()
      placeLabelsGroup.clearLayers()
      customGroup.clearLayers()
      posMarkerRef.current = null
      map.remove()
      mapRef.current = null
      canvasRef.current = null
      baseLayersRef.current = null
      placeLabelsRef.current = null
      customLayerRef.current = null
    }
    // Re-run only when level.id or interactive changes; PlanMap outer key={level.id} guarantees clean remount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level.id, interactive])

  // Re-invalidate during sheet/panel animations for 300ms
  useEffect(() => {
    if (transitionKey === undefined) return
    const map = mapRef.current
    if (!map) return
    let raf = 0
    const start = performance.now()
    const tick = () => {
      map.invalidateSize({ pan: false })
      if (performance.now() - start < 300) {
        raf = requestAnimationFrame(tick)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [transitionKey])

  // Render buildings, paths, route, and places on shared canvas
  useEffect(() => {
    const map = mapRef.current
    const group = baseLayersRef.current
    const labelsGroup = placeLabelsRef.current
    const canvas = canvasRef.current
    if (!map || !group || !labelsGroup || !canvas) return

    group.clearLayers()

    // Buildings: 18% fill opacity, 2px outline in building color
    for (const b of layers?.buildings ?? []) {
      if (b.polygon.length < 3) continue
      const color = b.color || '#2F6FED'
      const poly = L.polygon(
        b.polygon.map((pt) => toLatLng(level, pt[0], pt[1])),
        {
          renderer: canvas,
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.18,
          interactive: interactive && Boolean(onBuildingClickRef.current),
        },
      ).addTo(group)
      if (interactive && onBuildingClickRef.current) {
        poly.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          onBuildingClickRef.current?.(b)
        })
      }

      // Persistent building name plate (Plate White, Night Slate text, 4 px building-color band)
      const cx = b.polygon.reduce((acc, pt) => acc + pt[0], 0) / b.polygon.length
      const cy = b.polygon.reduce((acc, pt) => acc + pt[1], 0) / b.polygon.length
      const shortName =
        b.id === 'block-1' || b.name === 'Block 1'
          ? 'B1'
          : b.id === 'block-23' || b.name === 'Block 2 & 3'
            ? 'B2 and B3'
            : b.name
      const plateMarker = L.marker(toLatLng(level, cx, cy), {
        interactive: interactive && Boolean(onBuildingClickRef.current),
        icon: L.divIcon({
          className: 'ct-building-plate',
          html: `<div style="transform:translate(-50%,-50%);display:inline-flex;align-items:stretch;overflow:hidden;border-radius:6px;background:#F6F7F4;color:#1D2A36;border:1px solid rgba(29,42,54,0.22);box-shadow:0 2px 0 rgba(0,0,0,0.35);font-family:Barlow,system-ui,sans-serif;font-weight:600;font-size:14px;line-height:1.2;white-space:nowrap;"><span style="width:4px;background:${color};flex-shrink:0;"></span><span style="padding:4px 10px;">${shortName.replace(/</g, '&lt;')}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      }).addTo(group)
      if (interactive && onBuildingClickRef.current) {
        plateMarker.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          onBuildingClickRef.current?.(b)
        })
      }
    }

    // Paths: non-interactive, smoothFactor 1.5, shared canvas
    for (const p of layers?.paths ?? []) {
      if (p.polyline.length < 2) continue
      const isCurrent = layers?.currentPathId != null && p.id === layers.currentPathId
      L.polyline(
        p.polyline.map((pt) => toLatLng(level, pt[0], pt[1])),
        {
          renderer: canvas,
          interactive: false,
          smoothFactor: 1.5,
          color: isCurrent ? '#38bdf8' : '#94a3b8',
          weight: isCurrent ? 3.5 : 2,
          opacity: isCurrent ? 0.95 : 0.45,
        },
      ).addTo(group)
    }

    // Route polyline
    if (layers?.routePoints && layers.routePoints.length >= 2) {
      L.polyline(
        layers.routePoints.map((pt) => toLatLng(level, pt[0], pt[1])),
        {
          renderer: canvas,
          interactive: false,
          smoothFactor: 1.5,
          color: '#0FA38F',
          weight: 4,
          opacity: 0.95,
        },
      ).addTo(group)
    }

    // Places: circle markers on canvas, plus zoom-culled labels when zoom >= labelZoom
    const places = layers?.places ?? []
    for (const pl of places) {
      const m = L.circleMarker(toLatLng(level, pl.x, pl.y), {
        renderer: canvas,
        radius: interactive ? 5 : 3.5,
        color: '#F6F7F4',
        weight: 1.5,
        fillColor: '#F2A71B',
        fillOpacity: 1,
        interactive: interactive && Boolean(onPlaceClickRef.current),
      }).addTo(group)
      if (interactive && onPlaceClickRef.current) {
        m.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          onPlaceClickRef.current?.(pl)
        })
      }
    }

    const labelZoom = layers?.labelZoom ?? 0
    const syncPlaceLabels = () => {
      labelsGroup.clearLayers()
      if (!interactive || map.getZoom() < labelZoom || places.length === 0) return
      const viewBounds = map.getBounds()
      for (const pl of places) {
        const ll = L.latLng(toLatLng(level, pl.x, pl.y))
        if (!viewBounds.contains(ll)) continue
        const labelMarker = L.marker(ll, {
          interactive: Boolean(onPlaceClickRef.current),
          icon: L.divIcon({
            className: 'ct-place-label',
            html: `<div style="transform:translate(-50%,-130%);white-space:nowrap;background:#1D2A36;color:#F6F7F4;border:1px solid rgba(246,247,244,0.22);border-radius:6px;padding:2px 6px;font-size:11px;font-weight:600;box-shadow:0 2px 0 rgba(0,0,0,0.35);pointer-events:auto;">${pl.name.replace(/</g, '&lt;')}</div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
        }).addTo(labelsGroup)
        if (onPlaceClickRef.current) {
          labelMarker.on('click', (e) => {
            L.DomEvent.stopPropagation(e)
            onPlaceClickRef.current?.(pl)
          })
        }
      }
    }

    syncPlaceLabels()
    map.on('zoomend moveend', syncPlaceLabels)
    return () => {
      map.off('zoomend moveend', syncPlaceLabels)
    }
  }, [level, interactive, layers])

  // Custom layer callback for admin editors
  useEffect(() => {
    const map = mapRef.current
    const layer = customLayerRef.current
    const canvas = canvasRef.current
    if (!map || !layer || !canvas || !onCustomLayerUpdate) return
    layer.clearLayers()
    onCustomLayerUpdate({ map, layer, canvas, level })
  }, [level, onCustomLayerUpdate])

  // Imperative position marker update (north-up; only inner cone rotates)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!position) {
      if (posMarkerRef.current) {
        posMarkerRef.current.remove()
        posMarkerRef.current = null
      }
      return
    }
    const ll = L.latLng(toLatLng(level, position.x, position.y))
    if (!posMarkerRef.current) {
      const icon = L.divIcon({
        className: 'ct-pos-marker',
        html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
          <div class="ct-view-cone" style="position:absolute;inset:0;transform:rotate(${position.heading}deg);display:flex;justify-content:center;">
            <div style="width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;border-bottom:16px solid rgba(15,163,143,0.48);transform:translateY(-5px);"></div>
          </div>
          <div style="width:12px;height:12px;border-radius:9999px;background:#0FA38F;border:2px solid #F6F7F4;box-shadow:0 1px 3px rgba(0,0,0,0.6);"></div>
        </div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      })
      posMarkerRef.current = L.marker(ll, { icon, interactive: false, zIndexOffset: 1000 }).addTo(map)
    } else {
      posMarkerRef.current.setLatLng(ll)
      const cone = posMarkerRef.current.getElement()?.querySelector('.ct-view-cone') as HTMLElement | null
      if (cone) {
        cone.style.transform = `rotate(${position.heading}deg)`
      }
    }

    if (position.autoPan) {
      const central = map.getBounds().pad(-0.2)
      if (!central.contains(ll)) {
        map.panTo(ll, { animate: false })
      }
    }
  }, [level, position])

  return (
    <div
      className={`relative overflow-hidden bg-[#1D2A36] ${className}`}
      data-testid={testId}
    >
      <div
        ref={containerRef}
        className="w-full h-full !bg-[#1D2A36]"
      />
      {showNorth && (
        <div
          aria-label="North indicator"
          className="pointer-events-none absolute top-2 right-2 z-[450] flex h-7 w-7 flex-col items-center justify-center rounded-md border border-white/20 bg-[#1D2A36]/90 text-[10px] font-bold leading-none text-[#F6F7F4]"
        >
          <span className="text-[#0FA38F]">▲</span>
          <span>N</span>
        </div>
      )}
      {showScaleBar && scaleInfo && (
        <div
          aria-label={`Scale ${scaleInfo.label}`}
          className="pointer-events-none absolute bottom-2 left-2 z-[450] flex flex-col items-start gap-0.5 rounded bg-[#1D2A36]/90 px-1.5 py-1 text-[10px] font-medium text-[#F6F7F4] border border-white/15"
        >
          <span>{scaleInfo.label}</span>
          <div
            className="h-1 border-b-2 border-l-2 border-r-2 border-[#F6F7F4]"
            style={{ width: `${scaleInfo.widthPx}px` }}
          />
        </div>
      )}
      {Boolean((level as { schematic?: boolean }).schematic) && interactive && (
        <div
          data-testid="schematic-badge"
          className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-[450] rounded bg-[#1D2A36]/90 px-2.5 py-1 text-[11px] font-medium text-[#A9B6C2] border border-white/15 whitespace-nowrap"
        >
          Schematic map, not to scale
        </div>
      )}
    </div>
  )
}

export function PlanMap(props: PlanMapProps) {
  return <PlanMapInner key={props.level.id} {...props} />
}
