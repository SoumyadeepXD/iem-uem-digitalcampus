import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { adminApi, type LinkOut } from '../../api/adminClient'
import type { BuildingOut, LevelOut } from '../../api/client'
import { fromLatLng, toLatLng, unitScale } from '../../lib/geo'

export function AdminBuildingsPage() {
  const [levels, setLevels] = useState<LevelOut[]>([])
  const [links, setLinks] = useState<LinkOut[]>([])
  const [buildings, setBuildings] = useState<BuildingOut[]>([])
  const [polygon, setPolygon] = useState<[number, number][]>([])
  const [name, setName] = useState('')
  const [floors, setFloors] = useState('')
  const [entranceIds, setEntranceIds] = useState('')
  const [gallery, setGallery] = useState('')

  const mapDivRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const grpRef = useRef<L.LayerGroup | null>(null)

  const refresh = async () => {
    const [lvls, ls, bs] = await Promise.all([
      adminApi.listLevels(),
      adminApi.listLinks(),
      adminApi.listBuildings(),
    ])
    setLevels(lvls)
    setLinks(ls)
    setBuildings(bs)
  }

  useEffect(() => {
    void refresh()
  }, [])

  const outdoor = levels.find((l) => l.kind === 'outdoor')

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
      maxZoom: 4,
    })
    const scale = unitScale(outdoor)
    const bounds: L.LatLngBoundsExpression = [
      [-outdoor.plan_h / scale, 0],
      [0, outdoor.plan_w / scale],
    ]
    if (outdoor.tiles) {
      L.tileLayer(outdoor.tiles.url_template, {
        minZoom: 0,
        maxNativeZoom: outdoor.tiles.max_zoom,
        maxZoom: outdoor.tiles.max_zoom + 2,
        noWrap: true,
        bounds,
      }).addTo(map)
    } else {
      L.imageOverlay(outdoor.plan_url, bounds).addTo(map)
    }
    map.fitBounds(bounds)
    grpRef.current = L.layerGroup().addTo(map)
    map.on('click', (e: L.LeafletMouseEvent) => {
      const [px, py] = fromLatLng(outdoor, e.latlng.lat, e.latlng.lng)
      setPolygon((prev) => [...prev, [Math.round(px), Math.round(py)]])
    })
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [outdoor?.id, outdoor?.plan_url])

  useEffect(() => {
    const grp = grpRef.current
    if (!grp || !outdoor) return
    grp.clearLayers()
    for (const b of buildings) {
      if (b.polygon.length >= 3) {
        L.polygon(
          b.polygon.map((pt) => toLatLng(outdoor, pt[0], pt[1])),
          { color: '#38bdf8', fillOpacity: 0.2 },
        )
          .bindTooltip(b.name)
          .addTo(grp)
      }
    }
    if (polygon.length >= 2) {
      L.polygon(
        polygon.map((pt) => toLatLng(outdoor, pt[0], pt[1])),
        { color: '#22c55e', fillOpacity: 0.25 },
      ).addTo(grp)
    }
  }, [outdoor, buildings, polygon])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!outdoor || polygon.length < 3) return
    await adminApi.createBuilding({
      name,
      level_id: outdoor.id,
      polygon,
      entrance_link_ids: entranceIds.split(',').map((s) => s.trim()).filter(Boolean),
      floors: floors.split(',').map((s) => s.trim()).filter(Boolean),
      gallery: gallery.split(',').map((s) => s.trim()).filter(Boolean),
    })
    setName('')
    setPolygon([])
    setFloors('')
    setEntranceIds('')
    setGallery('')
    await refresh()
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold">Buildings</h2>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          {outdoor?.plan_url ? (
            <div ref={mapDivRef} className="h-[380px] rounded-xl overflow-hidden border border-white/10" />
          ) : (
            <div className="h-64 rounded-xl border border-white/10 flex items-center justify-center text-xs text-neutral-400">
              Create an outdoor level with plan image first
            </div>
          )}
        </div>
        <form onSubmit={handleCreate} className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Add building ({polygon.length} pts)</h3>
            <button type="button" onClick={() => setPolygon([])} className="text-neutral-400 hover:text-white">
              Clear
            </button>
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Building name"
            required
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <input
            value={floors}
            onChange={(e) => setFloors(e.target.value)}
            placeholder="Floor level IDs (comma-separated)"
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <input
            value={entranceIds}
            onChange={(e) => setEntranceIds(e.target.value)}
            placeholder={`Entrance link IDs (${links.filter((l) => l.kind === 'entrance').map((l) => l.id).join(', ')})`}
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <input
            value={gallery}
            onChange={(e) => setGallery(e.target.value)}
            placeholder="Gallery URLs (comma-separated)"
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={!outdoor || polygon.length < 3}
            className="w-full py-2 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-medium"
          >
            Create building
          </button>
        </form>
      </div>

      <div className="space-y-2">
        {buildings.map((b) => (
          <div key={b.id} className="flex items-center justify-between p-3 rounded-xl bg-neutral-900 border border-white/10 text-xs">
            <div>
              <span className="font-semibold text-sm">{b.name}</span>
              <span className="text-neutral-400 ml-2">floors: {(b.floors ?? []).join(', ') || 'none'}</span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await adminApi.deleteBuilding(b.id)
                await refresh()
              }}
              className="px-2.5 py-1 rounded bg-red-900/70 hover:bg-red-800 text-red-100"
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
