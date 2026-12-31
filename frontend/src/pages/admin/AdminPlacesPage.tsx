import L from 'leaflet'
import { useCallback, useEffect, useState } from 'react'
import { adminApi } from '../../api/adminClient'
import { fetchNearest, type LevelOut, type PlaceOut } from '../../api/client'
import { PlanMap, type CustomLayerContext } from '../../components/PlanMap'
import { toLatLng } from '../../lib/geo'

export function AdminPlacesPage() {
  const [levels, setLevels] = useState<LevelOut[]>([])
  const [places, setPlaces] = useState<PlaceOut[]>([])
  const [levelId, setLevelId] = useState('')
  const [anchor, setAnchor] = useState<{ path_id: string; s_m: number; x: number; y: number } | null>(null)
  const [form, setForm] = useState({
    name: '',
    aliases: '',
    category: 'lab',
    tags: '',
    description: '',
  })

  const refresh = async () => {
    const [lvls, pls] = await Promise.all([adminApi.listLevels(), adminApi.listPlaces()])
    setLevels(lvls)
    setPlaces(pls)
    if (!levelId && lvls.length > 0) setLevelId(lvls[0].id)
  }

  useEffect(() => {
    void refresh()
  }, [])

  const activeLevel = levels.find((l) => l.id === levelId)

  const handleMapClick = useCallback(
    async (px: number, py: number) => {
      if (!activeLevel) return
      try {
        const res = await fetchNearest(activeLevel.id, px, py, 1)
        if (res.length > 0) {
          setAnchor({ path_id: res[0].path_id, s_m: res[0].s_m, x: res[0].x, y: res[0].y })
        }
      } catch {
        // ignore
      }
    },
    [activeLevel],
  )

  const handleCustomLayer = useCallback(
    ({ layer, level: lvl }: CustomLayerContext) => {
      for (const pl of places) {
        if (pl.level_id !== lvl.id) continue
        L.circleMarker(toLatLng(lvl, pl.x, pl.y), {
          radius: 6,
          color: '#fff',
          fillColor: '#f59e0b',
          fillOpacity: 1,
        })
          .bindTooltip(pl.name)
          .addTo(layer)
      }
      if (anchor) {
        L.circleMarker(toLatLng(lvl, anchor.x, anchor.y), {
          radius: 7,
          color: '#fff',
          fillColor: '#38bdf8',
          fillOpacity: 1,
        }).addTo(layer)
      }
    },
    [places, anchor],
  )

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!anchor) return
    await adminApi.createPlace({
      name: form.name,
      aliases: form.aliases.split(',').map((s) => s.trim()).filter(Boolean),
      category: form.category,
      tags: form.tags.split(',').map((s) => s.trim()).filter(Boolean),
      path_id: anchor.path_id,
      s_m: anchor.s_m,
      description: form.description,
    })
    setForm({ name: '', aliases: '', category: 'lab', tags: '', description: '' })
    setAnchor(null)
    await refresh()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="text-base font-semibold">Places</h2>
        <select
          value={levelId}
          onChange={(e) => setLevelId(e.target.value)}
          className="rounded bg-neutral-900 border border-white/10 px-2.5 py-1.5 text-xs"
        >
          {levels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          {activeLevel?.plan_url ? (
            <div className="h-[380px] rounded-xl overflow-hidden border border-white/10">
              <PlanMap
                level={activeLevel}
                interactive={true}
                zoomControlPosition="topleft"
                onMapClick={handleMapClick}
                onCustomLayerUpdate={handleCustomLayer}
              />
            </div>
          ) : (
            <div className="h-[380px] rounded-xl border border-white/10 flex items-center justify-center text-neutral-500">
              No plan uploaded for this level
            </div>
          )}
        </div>
        <form onSubmit={handleCreate} className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-2.5 text-xs">
          <h3 className="font-semibold text-sm">Drop pin on plan to add place</h3>
          <div className="text-neutral-400">
            Anchor: {anchor ? `${anchor.path_id} @ ${anchor.s_m.toFixed(1)}m` : 'click plan'}
          </div>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Name"
            required
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <input
            value={form.aliases}
            onChange={(e) => setForm({ ...form, aliases: e.target.value })}
            placeholder="Aliases (comma-separated)"
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <input
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            placeholder="Category (lab, hall, food, other)"
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <input
            value={form.tags}
            onChange={(e) => setForm({ ...form, tags: e.target.value })}
            placeholder="Tags (comma-separated)"
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Description"
            rows={2}
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={!anchor}
            className="w-full py-2 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-medium"
          >
            Create place
          </button>
        </form>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-900 text-neutral-400">
            <tr>
              <th className="p-2.5">Name</th>
              <th className="p-2.5">Category</th>
              <th className="p-2.5">Path (s)</th>
              <th className="p-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {places.map((pl) => (
              <tr key={pl.id}>
                <td className="p-2.5 font-medium">{pl.name}</td>
                <td className="p-2.5 text-neutral-300">{pl.category}</td>
                <td className="p-2.5 text-neutral-400">
                  {pl.path_id} ({pl.s_m.toFixed(1)}m)
                </td>
                <td className="p-2.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await adminApi.deletePlace(pl.id)
                      await refresh()
                    }}
                    className="px-2 py-1 rounded bg-red-900/70 hover:bg-red-800 text-red-100"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
