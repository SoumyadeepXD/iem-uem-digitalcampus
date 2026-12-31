import L from 'leaflet'
import { useCallback, useEffect, useRef, useState } from 'react'
import { adminApi, type LinkOut, type PathAdminOut } from '../../api/adminClient'
import { fetchNearest, type LevelOut } from '../../api/client'
import { PlanMap, type CustomLayerContext } from '../../components/PlanMap'
import { toLatLng } from '../../lib/geo'

export function AdminLinksPage() {
  const [levels, setLevels] = useState<LevelOut[]>([])
  const [paths, setPaths] = useState<PathAdminOut[]>([])
  const [links, setLinks] = useState<LinkOut[]>([])
  const [levelId, setLevelId] = useState('')
  const [kind, setKind] = useState<'junction' | 'entrance' | 'stairs' | 'lift'>('junction')
  const [label, setLabel] = useState('')
  const [pickA, setPickA] = useState<{ path_id: string; s_m: number } | null>(null)
  const [pickB, setPickB] = useState<{ path_id: string; s_m: number } | null>(null)
  const [pickMode, setPickMode] = useState<'none' | 'a' | 'b'>('none')
  const [warnings, setWarnings] = useState<string[]>([])

  const pickModeRef = useRef<'none' | 'a' | 'b'>('none')
  pickModeRef.current = pickMode

  const refresh = async () => {
    const [lvls, ps, ls] = await Promise.all([
      adminApi.listLevels(),
      adminApi.listPaths(1),
      adminApi.listLinks(),
    ])
    setLevels(lvls)
    setPaths(ps)
    setLinks(ls)
    if (!levelId && lvls.length > 0) setLevelId(lvls[0].id)
  }

  useEffect(() => {
    void refresh()
  }, [])

  const activeLevel = levels.find((l) => l.id === levelId)

  const handleMapClick = useCallback(
    async (px: number, py: number) => {
      if (!activeLevel || pickModeRef.current === 'none') return
      try {
        const res = await fetchNearest(activeLevel.id, px, py, 1)
        if (res.length > 0) {
          const picked = { path_id: res[0].path_id, s_m: res[0].s_m }
          if (pickModeRef.current === 'a') setPickA(picked)
          else setPickB(picked)
          setPickMode('none')
        }
      } catch {
        // ignore if no published nodes
      }
    },
    [activeLevel],
  )

  const handleCustomLayer = useCallback(
    ({ layer, level: lvl }: CustomLayerContext) => {
      const pathMap = new Map(paths.map((p) => [p.id, p]))
      for (const p of paths) {
        if (p.level_id !== lvl.id || p.polyline.length < 2) continue
        const isTwin = Boolean(p.reverse_of)
        L.polyline(
          p.polyline.map((pt) => toLatLng(lvl, pt[0], pt[1])),
          {
            color: isTwin ? '#c084fc' : '#38bdf8',
            weight: isTwin ? 2 : 3,
            dashArray: isTwin ? '5 5' : undefined,
          },
        )
          .bindTooltip(`${p.id}${isTwin ? ` (twin of ${p.reverse_of})` : ''}`)
          .addTo(layer)
      }

      const sampleApprox = (p: PathAdminOut, sM: number): [number, number] | null => {
        if (p.polyline.length < 2 || p.length_m <= 0) return null
        const f = Math.max(0, Math.min(1, sM / p.length_m))
        const a = p.polyline[0]
        const b = p.polyline[p.polyline.length - 1]
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
      }

      for (const lnk of links) {
        const pa = pathMap.get(lnk.path_a)
        const pb = pathMap.get(lnk.path_b)
        const refPath = pa?.level_id === lvl.id ? pa : pb?.level_id === lvl.id ? pb : null
        if (!refPath) continue
        const refS = refPath.id === lnk.path_a ? lnk.s_a : lnk.s_b
        const pt = sampleApprox(refPath, refS)
        if (!pt) continue
        const ll = toLatLng(lvl, pt[0], pt[1])
        L.circleMarker(ll, {
          radius: 6,
          color: '#fff',
          weight: 1.5,
          fillColor: lnk.status === 'confirmed' ? '#22c55e' : '#f59e0b',
          fillOpacity: 0.95,
        })
          .bindTooltip(`${lnk.kind} (${lnk.status}): ${lnk.path_a} ↔ ${lnk.path_b}`)
          .addTo(layer)
      }
    },
    [paths, links],
  )

  const handlePropose = async () => {
    if (!levelId) return
    const res = await adminApi.proposeLinks(levelId)
    setWarnings(res.warnings)
    await refresh()
  }

  const handleCreateManual = async () => {
    if (!pickA || !pickB) return
    await adminApi.createLink({
      kind,
      path_a: pickA.path_id,
      s_a: pickA.s_m,
      path_b: pickB.path_id,
      s_b: pickB.s_m,
      status: 'confirmed',
      label: label || null,
    })
    setPickA(null)
    setPickB(null)
    setLabel('')
    await refresh()
  }

  const handleProposeLifts = async () => {
    const res = await adminApi.proposeLiftLinks()
    setWarnings(res.warnings)
    await refresh()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">Links & Twins</h2>
          <select
            value={levelId}
            onChange={(e) => setLevelId(e.target.value)}
            className="rounded bg-neutral-900 border border-white/10 px-2.5 py-1.5 text-xs"
          >
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.id})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePropose()}
            className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white"
          >
            Propose junctions on level
          </button>
          <button
            type="button"
            onClick={() => void handleProposeLifts()}
            className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-xs font-medium text-white"
          >
            Propose lift links
          </button>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/30 text-xs text-amber-200">
          {warnings.join('; ')}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          {activeLevel?.plan_url ? (
            <div className="h-[400px] rounded-xl overflow-hidden border border-white/10">
              <PlanMap
                level={activeLevel}
                interactive={true}
                zoomControlPosition="topleft"
                onMapClick={handleMapClick}
                onCustomLayerUpdate={handleCustomLayer}
              />
            </div>
          ) : (
            <div className="h-[400px] rounded-xl border border-white/10 flex items-center justify-center text-neutral-500">
              No plan uploaded for this level
            </div>
          )}
        </div>

        <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-3 text-xs">
          <h3 className="font-semibold text-sm">Create manual link</h3>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          >
            <option value="junction">junction</option>
            <option value="entrance">entrance</option>
            <option value="stairs">stairs</option>
            <option value="lift">lift</option>
          </select>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Optional label (e.g. Enter Block A)"
            className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPickMode('a')}
              className={`px-2.5 py-1.5 rounded ${pickMode === 'a' ? 'bg-sky-600 text-white' : 'bg-neutral-800'}`}
            >
              Pick Point A
            </button>
            <span className="truncate text-neutral-400">
              {pickA ? `${pickA.path_id} @ ${pickA.s_m}m` : 'none'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPickMode('b')}
              className={`px-2.5 py-1.5 rounded ${pickMode === 'b' ? 'bg-sky-600 text-white' : 'bg-neutral-800'}`}
            >
              Pick Point B
            </button>
            <span className="truncate text-neutral-400">
              {pickB ? `${pickB.path_id} @ ${pickB.s_m}m` : 'none'}
            </span>
          </div>
          <button
            type="button"
            disabled={!pickA || !pickB}
            onClick={() => void handleCreateManual()}
            className="w-full py-2 rounded bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 text-white font-medium"
          >
            Create link
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-900 text-neutral-400">
            <tr>
              <th className="p-2.5">Kind</th>
              <th className="p-2.5">Path A (s)</th>
              <th className="p-2.5">Path B (s)</th>
              <th className="p-2.5">Label</th>
              <th className="p-2.5">Status</th>
              <th className="p-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {links.map((lnk) => (
              <tr key={lnk.id}>
                <td className="p-2.5 font-medium">{lnk.kind}</td>
                <td className="p-2.5 text-neutral-300">
                  {lnk.path_a} ({lnk.s_a.toFixed(1)}m)
                </td>
                <td className="p-2.5 text-neutral-300">
                  {lnk.path_b} ({lnk.s_b.toFixed(1)}m)
                </td>
                <td className="p-2.5 text-neutral-400">{lnk.label ?? '—'}</td>
                <td className="p-2.5">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] ${
                      lnk.status === 'confirmed'
                        ? 'bg-emerald-900/70 text-emerald-200'
                        : 'bg-amber-900/70 text-amber-200'
                    }`}
                  >
                    {lnk.status}
                  </span>
                </td>
                <td className="p-2.5 flex items-center gap-2">
                  {lnk.status === 'proposed' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await adminApi.updateLink(lnk.id, { status: 'confirmed' })
                        await refresh()
                      }}
                      className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white"
                    >
                      Confirm
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await adminApi.deleteLink(lnk.id)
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
