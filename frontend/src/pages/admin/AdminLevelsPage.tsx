import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { adminApi } from '../../api/adminClient'
import type { LevelOut } from '../../api/client'
import { fromLatLng, toLatLng, unitScale } from '../../lib/geo'

export function AdminLevelsPage() {
  const [levels, setLevels] = useState<LevelOut[]>([])
  const [selected, setSelected] = useState<LevelOut | null>(null)
  const [form, setForm] = useState({
    id: '',
    name: '',
    kind: 'floor' as 'outdoor' | 'floor',
    zone: '',
    floor_code: 'g',
    order: 0,
  })
  const [calPts, setCalPts] = useState<[number, number][]>([])
  const [calMeters, setCalMeters] = useState('10')
  const [tileMsg, setTileMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const mapDivRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const overlayRef = useRef<L.LayerGroup | null>(null)

  const refresh = async () => {
    const list = await adminApi.listLevels()
    setLevels(list)
    if (selected) {
      setSelected(list.find((l) => l.id === selected.id) ?? null)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    if (!mapDivRef.current || !selected?.plan_url) return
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
    const scale = unitScale(selected)
    const bounds: L.LatLngBoundsExpression = [
      [-selected.plan_h / scale, 0],
      [0, selected.plan_w / scale],
    ]
    if (selected.tiles) {
      L.tileLayer(selected.tiles.url_template, {
        minZoom: 0,
        maxNativeZoom: selected.tiles.max_zoom,
        maxZoom: selected.tiles.max_zoom + 2,
        noWrap: true,
        bounds,
      }).addTo(map)
    } else {
      L.imageOverlay(selected.plan_url, bounds).addTo(map)
    }
    map.fitBounds(bounds)
    const grp = L.layerGroup().addTo(map)
    overlayRef.current = grp
    map.on('click', (e: L.LeafletMouseEvent) => {
      const [px, py] = fromLatLng(selected, e.latlng.lat, e.latlng.lng)
      setCalPts((prev) => (prev.length >= 2 ? [[px, py]] : [...prev, [px, py]]))
    })
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [selected?.id, selected?.plan_url, selected?.tiles?.max_zoom])

  useEffect(() => {
    const grp = overlayRef.current
    if (!grp || !selected) return
    grp.clearLayers()
    const lls = calPts.map((pt) => toLatLng(selected, pt[0], pt[1]))
    for (const ll of lls) {
      L.circleMarker(ll, { radius: 5, color: '#38bdf8', fillOpacity: 1 }).addTo(grp)
    }
    if (lls.length === 2) {
      L.polyline(lls, { color: '#38bdf8', weight: 3 }).addTo(grp)
    }
  }, [calPts, selected])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    try {
      const created = await adminApi.createLevel(form)
      setForm({ id: '', name: '', kind: 'floor', zone: '', floor_code: 'g', order: 0 })
      await refresh()
      setSelected(created)
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to create level')
    }
  }

  const handlePlanUpload = async (file: File) => {
    if (!selected) return
    setTileMsg('Uploading plan…')
    const res = await adminApi.uploadPlan(selected.id, file)
    if (res.job_id) {
      const poll = async () => {
        const j = await adminApi.getJob(res.job_id!)
        setTileMsg(`Tiling: ${Math.round(j.progress * 100)}% — ${j.message}`)
        if (j.status === 'done' || j.status === 'failed') {
          await refresh()
          return
        }
        window.setTimeout(() => void poll(), 500)
      }
      void poll()
    } else {
      setTileMsg('Plan uploaded')
      await refresh()
    }
  }

  const handleCalibrate = async () => {
    if (!selected || calPts.length !== 2) return
    const meters = Number.parseFloat(calMeters)
    if (!Number.isFinite(meters) || meters <= 0) return
    await adminApi.calibrateLevel(selected.id, calPts[0], calPts[1], meters)
    setCalPts([])
    await refresh()
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="space-y-4">
        <h2 className="text-base font-semibold">Levels</h2>
        <div className="space-y-2">
          {levels.map((lvl) => (
            <button
              key={lvl.id}
              type="button"
              onClick={() => {
                setSelected(lvl)
                setCalPts([])
              }}
              className={`w-full text-left p-3 rounded-xl border transition ${
                selected?.id === lvl.id
                  ? 'bg-sky-950/50 border-sky-500'
                  : 'bg-neutral-900 border-white/10 hover:border-white/25'
              }`}
            >
              <div className="font-medium text-sm">{lvl.name}</div>
              <div className="text-xs text-neutral-400">
                {lvl.id} · {lvl.kind} ·{' '}
                {lvl.m_per_px ? `${lvl.m_per_px.toFixed(4)} m/px` : 'uncalibrated'}
              </div>
            </button>
          ))}
        </div>

        <form onSubmit={handleCreate} className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-2.5">
          <h3 className="text-sm font-semibold">Create level</h3>
          {err && <p className="text-xs text-red-400">{err}</p>}
          <input
            value={form.id}
            onChange={(e) => setForm({ ...form, id: e.target.value })}
            placeholder="id (e.g. blockA_g)"
            required
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
          />
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Name (e.g. Block A Ground)"
            required
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value as 'outdoor' | 'floor' })}
              className="rounded bg-neutral-800 px-2 py-1.5 text-xs"
            >
              <option value="floor">floor</option>
              <option value="outdoor">outdoor</option>
            </select>
            <input
              type="number"
              value={form.order}
              onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
              placeholder="order"
              className="rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={form.zone}
              onChange={(e) => setForm({ ...form, zone: e.target.value })}
              placeholder="zone (blockA)"
              required
              className="rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
            />
            <input
              value={form.floor_code}
              onChange={(e) => setForm({ ...form, floor_code: e.target.value })}
              placeholder="floor (g, f1, na)"
              required
              className="rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
            />
          </div>
          <button type="submit" className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-xs font-medium">
            Create level
          </button>
        </form>
      </div>

      <div className="lg:col-span-2 space-y-4">
        {selected ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-neutral-900 border border-white/10">
              <div>
                <h3 className="font-semibold text-sm">{selected.name}</h3>
                <p className="text-xs text-neutral-400">
                  {selected.plan_w}×{selected.plan_h} px ·{' '}
                  {selected.m_per_px ? `scale ${selected.m_per_px.toFixed(5)} m/px` : 'uncalibrated'}
                </p>
              </div>
              <label className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs cursor-pointer">
                Upload plan PNG/WebP
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void handlePlanUpload(f)
                  }}
                />
              </label>
            </div>
            {tileMsg && <p className="text-xs text-sky-400">{tileMsg}</p>}

            {selected.plan_url ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-neutral-300">
                    Calibrate scale: click 2 points on plan ({calPts.length}/2)
                  </span>
                  <input
                    value={calMeters}
                    onChange={(e) => setCalMeters(e.target.value)}
                    className="w-20 rounded bg-neutral-800 px-2 py-1 text-xs"
                    placeholder="meters"
                  />
                  <span>m</span>
                  <button
                    type="button"
                    disabled={calPts.length !== 2}
                    onClick={() => void handleCalibrate()}
                    className="px-3 py-1 rounded bg-sky-600 disabled:opacity-40 text-white"
                  >
                    Set scale
                  </button>
                </div>
                <div ref={mapDivRef} className="h-[460px] rounded-xl overflow-hidden border border-white/10 bg-neutral-900" />
              </>
            ) : (
              <div className="h-64 rounded-xl border border-dashed border-white/15 flex items-center justify-center text-xs text-neutral-400">
                Upload a plan image to calibrate scale
              </div>
            )}
          </>
        ) : (
          <div className="h-64 rounded-xl border border-white/10 flex items-center justify-center text-xs text-neutral-400">
            Select a level to inspect or upload a plan
          </div>
        )}
      </div>
    </div>
  )
}
