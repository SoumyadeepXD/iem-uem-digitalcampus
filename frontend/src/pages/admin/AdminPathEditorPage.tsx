import L from 'leaflet'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { adminApi, getAdminToken, type JobOut, type PathAdminOut } from '../../api/adminClient'
import { fetchPath, type LevelOut, type PathOut } from '../../api/client'
import { PlanMap, type CustomLayerContext } from '../../components/PlanMap'
import { fromLatLng, toLatLng } from '../../lib/geo'

export function AdminPathEditorPage() {
  const { pathId } = useParams<{ pathId: string }>()
  const [path, setPath] = useState<PathAdminOut | null>(null)
  const [allPaths, setAllPaths] = useState<PathAdminOut[]>([])
  const [level, setLevel] = useState<LevelOut | null>(null)
  const [poly, setPoly] = useState<[number, number][]>([])
  const [anchors, setAnchors] = useState<Array<{ vertex: number; t_sec: number }>>([])
  const [labels, setLabels] = useState({ start: '', end: '' })
  const [spacing, setSpacing] = useState('0.6')
  const [blurAbsMin, setBlurAbsMin] = useState('')
  const [motionMin, setMotionMin] = useState('')
  const [job, setJob] = useState<JobOut | null>(null)
  const [publicPath, setPublicPath] = useState<PathOut | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [videoDuration, setVideoDuration] = useState(0)
  const [quickDoor, setQuickDoor] = useState<{
    corridorId: string
    sCorridor: number
    xy: [number, number]
  } | null>(null)

  const isRoomPath = useMemo(() => {
    const m = (pathId ?? '').match(/_path(\d{2})(?:_rev)?$/)
    return m ? Number.parseInt(m[1], 10) >= 21 : false
  }, [pathId])

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const shiftHeldRef = useRef(false)
  const otherVerticesRef = useRef<[number, number][]>([])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = true
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const load = async () => {
    if (!pathId) return
    const [pathsList, lvls] = await Promise.all([adminApi.listPaths(1), adminApi.listLevels()])
    setAllPaths(pathsList)
    const found = pathsList.find((p) => p.id === pathId) ?? null
    setPath(found)
    if (found) {
      setPoly(found.polyline.map((pt) => [pt[0], pt[1]]))
      setAnchors((found.anchors ?? []).map((a) => ({ vertex: a.vertex, t_sec: a.t_sec })))
      setLabels({ start: found.label_start, end: found.label_end })
      setSpacing(String(found.spacing_m))
      const params = (found.params ?? {}) as Record<string, unknown>
      setBlurAbsMin(params.blur_abs_min != null ? String(params.blur_abs_min) : '')
      setMotionMin(params.motion_min != null ? String(params.motion_min) : '')
      setLevel(lvls.find((l) => l.id === found.level_id) ?? null)

      const others: [number, number][] = []
      for (const op of pathsList) {
        if (op.id !== found.id && op.level_id === found.level_id) {
          for (const pt of op.polyline) others.push([pt[0], pt[1]])
        }
      }
      otherVerticesRef.current = others

      if (found.status === 'published') {
        fetchPath(found.id).then(setPublicPath).catch(() => setPublicPath(null))
      }
    }
  }

  useEffect(() => {
    void load()
  }, [pathId])

  const handlePlanClick = useCallback(
    async (px0: number, py0: number) => {
      if (isRoomPath && level) {
        if (!quickDoor) {
          if (!level.m_per_px) {
            setMsg('Calibrate level m_per_px first before room quick-draw')
            return
          }
          // Snap Click 1 (door) to nearest corridor polyline (NN < 21) within 2 m
          let best: { corridorId: string; sM: number; xy: [number, number]; distPx: number } | null = null
          for (const op of allPaths) {
            if (op.level_id !== level.id || op.polyline.length < 2) continue
            const m = op.id.match(/_path(\d{2})(?:_rev)?$/)
            if (m && Number.parseInt(m[1], 10) >= 21) continue
            let accM = 0
            for (let i = 1; i < op.polyline.length; i++) {
              const ax = op.polyline[i - 1][0]
              const ay = op.polyline[i - 1][1]
              const bx = op.polyline[i][0]
              const by = op.polyline[i][1]
              const dx = bx - ax
              const dy = by - ay
              const len2 = dx * dx + dy * dy
              const t = len2 > 0 ? Math.max(0, Math.min(1, ((px0 - ax) * dx + (py0 - ay) * dy) / len2)) : 0
              const sx = ax + t * dx
              const sy = ay + t * dy
              const distPx = Math.hypot(px0 - sx, py0 - sy)
              const segM = Math.hypot(dx, dy) * level.m_per_px
              const sM = accM + t * segM
              if (!best || distPx < best.distPx) {
                best = {
                  corridorId: op.id,
                  sM: Math.round(sM * 100) / 100,
                  xy: [Math.round(sx * 10) / 10, Math.round(sy * 10) / 10],
                  distPx,
                }
              }
              accM += segM
            }
          }
          if (!best || best.distPx * level.m_per_px > 2.0) {
            setMsg('Warning: no corridor within 2 m of clicked door point')
            return
          }
          setQuickDoor({ corridorId: best.corridorId, sCorridor: best.sM, xy: best.xy })
          setPoly([best.xy])
          setMsg(`Door snapped to ${best.corridorId} @ ${best.sM.toFixed(1)} m — now click room point`)
          return
        }

        // Click 2: room point -> 2-vertex polyline, save & create confirmed junction link
        const roomXY: [number, number] = [Math.round(px0 * 10) / 10, Math.round(py0 * 10) / 10]
        const nextPoly: [number, number][] = [quickDoor.xy, roomXY]
        setPoly(nextPoly)
        setAnchors([])
        setQuickDoor(null)
        if (path) {
          await adminApi.updatePath(path.id, { polyline: nextPoly, anchors: [] })
          await adminApi.createLink({
            kind: 'junction',
            path_a: quickDoor.corridorId,
            s_a: quickDoor.sCorridor,
            path_b: path.id,
            s_b: 0.0,
            status: 'confirmed',
            label: path.label_end || path.id,
          })
          setMsg(`Room saved (${nextPoly.length} pts), junction linked to ${quickDoor.corridorId}, reprocess queued`)
          await load()
        }
        return
      }

      let px = px0
      let py = py0
      for (const ov of otherVerticesRef.current) {
        if (Math.hypot(ov[0] - px, ov[1] - py) <= 10) {
          px = ov[0]
          py = ov[1]
          break
        }
      }
      setPoly((prev) => {
        if (shiftHeldRef.current && prev.length > 0) {
          const last = prev[prev.length - 1]
          if (Math.abs(px - last[0]) >= Math.abs(py - last[1])) {
            py = last[1]
          } else {
            px = last[0]
          }
        }
        return [...prev, [Math.round(px * 10) / 10, Math.round(py * 10) / 10]]
      })
    },
    [isRoomPath, level, quickDoor, allPaths, path, pathId],
  )

  const handleCustomLayer = useCallback(
    ({ layer, level: lvl }: CustomLayerContext) => {
      for (const op of allPaths) {
        if (op.id !== path?.id && op.level_id === lvl.id && op.polyline.length >= 2) {
          L.polyline(
            op.polyline.map((pt) => toLatLng(lvl, pt[0], pt[1])),
            { color: '#64748b', weight: 2, opacity: 0.45 },
          ).addTo(layer)
        }
      }

      if (poly.length >= 2) {
        L.polyline(
          poly.map((pt) => toLatLng(lvl, pt[0], pt[1])),
          { color: '#38bdf8', weight: 3.5 },
        ).addTo(layer)
      }

      poly.forEach((pt, idx) => {
        const ll = toLatLng(lvl, pt[0], pt[1])
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:14px;height:14px;border-radius:9999px;background:#38bdf8;border:2px solid #fff;font-size:9px;display:flex;align-items:center;justify-content:center;color:#000;font-weight:bold;">${idx}</div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        })
        const m = L.marker(ll, { icon, draggable: true }).addTo(layer)
        m.on('dragend', () => {
          const pos = m.getLatLng()
          const [nx, ny] = fromLatLng(lvl, pos.lat, pos.lng)
          setPoly((prev) =>
            prev.map((v, vi) => (vi === idx ? [Math.round(nx * 10) / 10, Math.round(ny * 10) / 10] : v)),
          )
        })
      })
    },
    [poly, allPaths, path?.id],
  )

  const liveLengthM = useMemo(() => {
    if (!level?.m_per_px || poly.length < 2) return 0
    let px = 0
    for (let i = 1; i < poly.length; i++) {
      px += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1])
    }
    return px * level.m_per_px
  }, [poly, level?.m_per_px])

  const cumMeters = useMemo(() => {
    if (!level?.m_per_px || poly.length === 0) return [0]
    const out = [0]
    for (let i = 1; i < poly.length; i++) {
      out.push(out[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]) * level.m_per_px)
    }
    return out
  }, [poly, level?.m_per_px])

  const handleSave = async (extraParams = false) => {
    if (!path) return
    const params: Record<string, number> = {}
    if (blurAbsMin) params.blur_abs_min = Number.parseFloat(blurAbsMin)
    if (motionMin) params.motion_min = Number.parseFloat(motionMin)

    const updated = await adminApi.updatePath(path.id, {
      polyline: poly,
      anchors,
      label_start: labels.start,
      label_end: labels.end,
      spacing_m: Number.parseFloat(spacing) || path.spacing_m,
      ...(extraParams ? { params } : {}),
    })
    setPath(updated)
    setMsg('Saved')
  }

  const handleProcess = async () => {
    if (!path) return
    await handleSave(true)
    const j = await adminApi.processPath(path.id, true)
    setJob(j)
    const poll = async () => {
      const cur = await adminApi.getJob(j.id)
      setJob(cur)
      if (cur.status === 'done' || cur.status === 'failed') {
        await load()
        return
      }
      window.setTimeout(() => void poll(), 400)
    }
    void poll()
  }

  if (!path) {
    return <div className="text-xs text-neutral-400">Loading path…</div>
  }

  const videoUrl = path.video_file
    ? `/media/raw/${path.video_file}?token=${encodeURIComponent(getAdminToken())}`
    : null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/admin/scan" className="text-xs text-sky-400 hover:text-sky-300">
            ← Back to paths
          </Link>
          <h2 className="text-lg font-semibold mt-1">{path.id}</h2>
          <p className="text-xs text-neutral-400">
            Level: {path.level_id} · Live length: {liveLengthM.toFixed(1)} m · Stored: {path.length_m.toFixed(1)} m · v{path.version} ({path.status})
          </p>
        </div>
        <div className="flex items-center gap-2">
          {msg && <span className="text-xs text-emerald-400">{msg}</span>}
          <button
            type="button"
            onClick={() => setPoly((p) => p.slice(0, -1))}
            className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs"
          >
            Undo vertex
          </button>
          <button
            type="button"
            onClick={() => void handleSave(true)}
            className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-medium"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => void handleProcess()}
            className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white"
          >
            Process clip
          </button>
          {path.version > 0 && (
            <button
              type="button"
              onClick={async () => {
                const next = path.status === 'published' ? 'processed' : 'published'
                const u = await adminApi.updatePath(path.id, { status: next })
                setPath(u)
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs text-white"
            >
              {path.status === 'published' ? 'Unpublish' : 'Publish'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Polyline editor */}
        <div className="space-y-2">
          <div className="text-xs text-neutral-400">
            {isRoomPath
              ? 'Room quick-draw (2 clicks): Click 1 = door on corridor (<= 2 m), Click 2 = room point.'
              : 'Click plan to add vertex (hold Shift = orthogonal snap; snaps to nearby vertices <= 10 px). Drag markers to adjust.'}
          </div>
          {level?.plan_url ? (
            <div className="h-[400px] rounded-xl overflow-hidden border border-white/10">
              <PlanMap
                level={level}
                interactive={true}
                zoomControlPosition="topleft"
                onMapClick={handlePlanClick}
                onCustomLayerUpdate={handleCustomLayer}
              />
            </div>
          ) : (
            <div className="h-64 rounded-xl border border-dashed border-white/15 flex items-center justify-center text-xs text-neutral-400">
              Upload a plan image on Levels first
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <input
              value={labels.start}
              onChange={(e) => setLabels({ ...labels, start: e.target.value })}
              placeholder="Start label"
              className="rounded bg-neutral-900 border border-white/10 px-2.5 py-1.5 text-xs"
            />
            <input
              value={labels.end}
              onChange={(e) => setLabels({ ...labels, end: e.target.value })}
              placeholder="End label"
              className="rounded bg-neutral-900 border border-white/10 px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        {/* Anchor editor & video scrubber */}
        <div className="space-y-3">
          {videoUrl ? (
            <video
              ref={videoRef}
              src={videoUrl}
              controls
              onLoadedMetadata={(e) => setVideoDuration(e.currentTarget.duration)}
              className="w-full rounded-xl bg-black border border-white/10 max-h-64"
            />
          ) : (
            <div className="h-48 rounded-xl border border-white/10 flex items-center justify-center text-xs text-neutral-400">
              No raw video attached
            </div>
          )}

          <div className="p-3 rounded-xl bg-neutral-900 border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Vertex Anchors</span>
              <button
                type="button"
                onClick={() => setAnchors([])}
                className="text-neutral-400 hover:text-white"
              >
                Clear anchors
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {poly.map((_, vIdx) => {
                const existing = anchors.find((a) => a.vertex === vIdx)
                return (
                  <button
                    key={vIdx}
                    type="button"
                    onClick={() => {
                      const t = videoRef.current ? Math.round(videoRef.current.currentTime * 100) / 100 : 0
                      setAnchors((prev) => [
                        ...prev.filter((a) => a.vertex !== vIdx),
                        { vertex: vIdx, t_sec: t },
                      ])
                    }}
                    className={`px-2 py-1 rounded text-[11px] border ${
                      existing
                        ? 'bg-sky-900/60 border-sky-500 text-sky-200'
                        : 'bg-neutral-800 border-white/10 text-neutral-300'
                    }`}
                  >
                    Mark v{vIdx} {existing ? `@ ${existing.t_sec}s` : ''}
                  </button>
                )
              })}
            </div>

            {/* Simple s(t) curve SVG */}
            {videoDuration > 0 && liveLengthM > 0 && (
              <svg viewBox="0 0 240 70" className="w-full h-16 bg-neutral-950 rounded border border-white/5">
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2"
                  points={[
                    [0, 0],
                    ...anchors
                      .slice()
                      .sort((a, b) => a.t_sec - b.t_sec)
                      .map((a) => [a.t_sec, cumMeters[a.vertex] ?? 0] as [number, number]),
                    [videoDuration, liveLengthM],
                  ]
                    .map(([t, s]) => `${(t / videoDuration) * 230 + 5},${65 - (s / liveLengthM) * 58}`)
                    .join(' ')}
                />
              </svg>
            )}
          </div>

          {/* Reprocess with overrides */}
          <div className="p-3 rounded-xl bg-neutral-900 border border-white/10 grid grid-cols-3 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-neutral-400">spacing_m</span>
              <input
                value={spacing}
                onChange={(e) => setSpacing(e.target.value)}
                className="w-full rounded bg-neutral-800 px-2 py-1"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">blur_abs_min</span>
              <input
                value={blurAbsMin}
                onChange={(e) => setBlurAbsMin(e.target.value)}
                placeholder="40.0"
                className="w-full rounded bg-neutral-800 px-2 py-1"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">motion_min</span>
              <input
                value={motionMin}
                onChange={(e) => setMotionMin(e.target.value)}
                placeholder="1.0"
                className="w-full rounded bg-neutral-800 px-2 py-1"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Job progress */}
      {job && (
        <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold">
              Job {job.id}: {job.status} ({Math.round(job.progress * 100)}%)
            </span>
            <span className="text-neutral-400">{job.message}</span>
          </div>
          <div className="w-full h-2 rounded-full bg-neutral-800 overflow-hidden">
            <div className="h-full bg-sky-500 transition-all" style={{ width: `${job.progress * 100}%` }} />
          </div>
          {job.log && (
            <pre className="max-h-32 overflow-y-auto bg-neutral-950 p-2 rounded text-[11px] text-neutral-400">
              {job.log}
            </pre>
          )}
        </div>
      )}

      {/* QA summary & frame strip */}
      {path.version > 0 && (
        <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-3 text-xs">
          <div className="font-semibold">
            QA Report: {JSON.stringify(path.qa)}
          </div>
          {publicPath && (
            <div className="flex gap-2 overflow-x-auto pb-2">
              {publicPath.nodes.map((n) => {
                const idx = Number(n[0])
                const mask = Number(n[5])
                const hasFlag = mask > 0
                return (
                  <div
                    key={idx}
                    className={`shrink-0 rounded border p-1 ${
                      hasFlag ? 'border-amber-500 bg-amber-950/30' : 'border-white/10'
                    }`}
                  >
                    <img
                      src={`${publicPath.frame_base}${String(idx).padStart(4, '0')}_t.webp`}
                      alt={`Frame ${idx}`}
                      className="w-24 h-14 object-cover rounded"
                    />
                    <div className="text-[10px] text-neutral-400 mt-1">
                      #{idx} · {Number(n[3]).toFixed(1)}m {hasFlag ? '⚠' : ''}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
