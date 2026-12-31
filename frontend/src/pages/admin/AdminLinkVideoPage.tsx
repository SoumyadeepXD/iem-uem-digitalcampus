import { useEffect, useMemo, useRef, useState } from 'react'
import { adminApi, getAdminToken, type LinkOut, type PathAdminOut } from '../../api/adminClient'
import { isRoomPathId } from '../../lib/geometryQueue'

export function AdminLinkVideoPage() {
  const [paths, setPaths] = useState<PathAdminOut[]>([])
  const [links, setLinks] = useState<LinkOut[]>([])
  const [mode, setMode] = useState<'room' | 'corridor'>('room')

  const [selectedRoomId, setSelectedRoomId] = useState('')
  const [selectedCorrId, setSelectedCorrId] = useState('')
  const [corrAId, setCorrAId] = useState('')
  const [corrBId, setCorrBId] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const corrVideoRef = useRef<HTMLVideoElement | null>(null)
  const corrAVideoRef = useRef<HTMLVideoElement | null>(null)
  const corrBVideoRef = useRef<HTMLVideoElement | null>(null)

  const refresh = async () => {
    const [ps, ls] = await Promise.all([adminApi.listPaths(1), adminApi.listLinks()])
    setPaths(ps)
    setLinks(ls)
  }

  useEffect(() => {
    void refresh()
  }, [])

  const linkedRoomIds = useMemo(() => {
    const set = new Set<string>()
    for (const l of links) {
      if (isRoomPathId(l.path_a)) set.add(l.path_a)
      if (isRoomPathId(l.path_b)) set.add(l.path_b)
    }
    return set
  }, [links])

  const allRooms = useMemo(() => paths.filter((p) => isRoomPathId(p.id)), [paths])
  const unlinkedRooms = useMemo(
    () => allRooms.filter((r) => !linkedRoomIds.has(r.id)),
    [allRooms, linkedRoomIds],
  )
  const corridors = useMemo(() => paths.filter((p) => !isRoomPathId(p.id)), [paths])

  useEffect(() => {
    if (!selectedRoomId && unlinkedRooms.length > 0) {
      setSelectedRoomId(unlinkedRooms[0].id)
    } else if (!selectedRoomId && allRooms.length > 0) {
      setSelectedRoomId(allRooms[0].id)
    }
  }, [unlinkedRooms, allRooms, selectedRoomId])

  const activeRoom = allRooms.find((r) => r.id === selectedRoomId) ?? null
  const sameLevelCorridors = useMemo(
    () => corridors.filter((c) => !activeRoom || c.level_id === activeRoom.level_id),
    [corridors, activeRoom],
  )

  useEffect(() => {
    if (sameLevelCorridors.length > 0 && !sameLevelCorridors.some((c) => c.id === selectedCorrId)) {
      setSelectedCorrId(sameLevelCorridors[0].id)
    }
  }, [sameLevelCorridors, selectedCorrId])

  useEffect(() => {
    if (!corrAId && corridors.length > 0) setCorrAId(corridors[0].id)
    if (!corrBId && corridors.length > 1) setCorrBId(corridors[1].id)
  }, [corridors, corrAId, corrBId])

  // Arrow keys step frames on the active corridor video
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      const v = corrVideoRef.current
      if (!v) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        v.currentTime = Math.min(v.duration || 9999, v.currentTime + 1 / 30)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        v.currentTime = Math.max(0, v.currentTime - 1 / 30)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tok = encodeURIComponent(getAdminToken())
  const videoUrl = (p: PathAdminOut | undefined | null) =>
    p?.video_file ? `/media/raw/${p.video_file}?token=${tok}` : ''

  const handleLinkRoom = async () => {
    if (!activeRoom || !selectedCorrId) return
    const tSec = corrVideoRef.current?.currentTime ?? 0
    const res = await adminApi.linkByVideo({
      mode: 'room',
      room_path_id: activeRoom.id,
      corridor_path_id: selectedCorrId,
      t_sec: tSec,
    })
    setMsg(`Linked ${activeRoom.id} to ${selectedCorrId} @ ${tSec.toFixed(1)}s (${res.link_id})`)
    await refresh()
  }

  const handleLinkCorridors = async () => {
    if (!corrAId || !corrBId || corrAId === corrBId) return
    const ta = corrAVideoRef.current?.currentTime ?? 0
    const tb = corrBVideoRef.current?.currentTime ?? 0
    const res = await adminApi.linkByVideo({
      mode: 'corridor',
      path_a: corrAId,
      t_sec_a: ta,
      path_b: corrBId,
      t_sec_b: tb,
    })
    setMsg(`Linked ${corrAId} <-> ${corrBId} (${res.link_id})`)
    await refresh()
  }

  const activeCorr = sameLevelCorridors.find((c) => c.id === selectedCorrId) ?? null
  const corrA = corridors.find((c) => c.id === corrAId) ?? null
  const corrB = corridors.find((c) => c.id === corrBId) ?? null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Link by video</h2>
          <p className="text-xs text-neutral-400">
            {allRooms.length - unlinkedRooms.length} of {allRooms.length} linked
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('room')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              mode === 'room' ? 'bg-sky-600 text-white' : 'bg-neutral-800 text-neutral-300'
            }`}
          >
            Room to corridor
          </button>
          <button
            type="button"
            onClick={() => setMode('corridor')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              mode === 'corridor' ? 'bg-sky-600 text-white' : 'bg-neutral-800 text-neutral-300'
            }`}
          >
            Link corridor to corridor
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-neutral-900 border border-emerald-500/30 text-xs text-emerald-300">
          {msg}
        </div>
      )}

      {mode === 'room' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <select
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="flex-1 rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
              >
                {allRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {linkedRoomIds.has(r.id) ? '✓ ' : '• '}
                    {r.id} ({r.label_end})
                  </option>
                ))}
              </select>
              {unlinkedRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const idx = unlinkedRooms.findIndex((r) => r.id === selectedRoomId)
                    const next = unlinkedRooms[(idx + 1) % unlinkedRooms.length]
                    if (next) setSelectedRoomId(next.id)
                  }}
                  className="px-3 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-xs"
                >
                  Next
                </button>
              )}
            </div>
            {activeRoom && (
              <>
                <img
                  src={`/media/frames/${activeRoom.id}/v${activeRoom.version}/0000_t.webp`}
                  alt="Room first frame"
                  className="w-40 rounded border border-white/15"
                />
                {activeRoom.video_file && (
                  <video src={videoUrl(activeRoom)} controls className="w-full rounded-lg bg-black" />
                )}
              </>
            )}
          </div>

          <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-3">
            <select
              value={selectedCorrId}
              onChange={(e) => setSelectedCorrId(e.target.value)}
              className="w-full rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
            >
              {sameLevelCorridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} ({c.label_start} → {c.label_end})
                </option>
              ))}
            </select>
            {activeCorr?.video_file && (
              <video ref={corrVideoRef} src={videoUrl(activeCorr)} controls className="w-full rounded-lg bg-black" />
            )}
            <div className="text-[11px] text-neutral-400">
              Use Left / Right arrow keys to step frames, then click below.
            </div>
            <button
              type="button"
              onClick={() => void handleLinkRoom()}
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
            >
              Link door here
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-3">
            <select
              value={corrAId}
              onChange={(e) => setCorrAId(e.target.value)}
              className="w-full rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
            >
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} ({c.level_id})
                </option>
              ))}
            </select>
            {corrA?.video_file && (
              <video ref={corrAVideoRef} src={videoUrl(corrA)} controls className="w-full rounded-lg bg-black" />
            )}
          </div>
          <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-3">
            <select
              value={corrBId}
              onChange={(e) => setCorrBId(e.target.value)}
              className="w-full rounded bg-neutral-800 px-2.5 py-1.5 text-xs"
            >
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} ({c.level_id})
                </option>
              ))}
            </select>
            {corrB?.video_file && (
              <video ref={corrBVideoRef} src={videoUrl(corrB)} controls className="w-full rounded-lg bg-black" />
            )}
            <button
              type="button"
              onClick={() => void handleLinkCorridors()}
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
            >
              Link corridor to corridor here
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
