import { useEffect, useRef, useState } from 'react'
import { adminApi } from '../../api/adminClient'
import { fetchExterior, type BuildingOut, type ExteriorVideoConfig } from '../../api/client'

export function AdminExteriorPage() {
  const [url, setUrl] = useState('/media/exterior/exterior_1080.mp4')
  const [poster, setPoster] = useState('/media/exterior/poster.jpg')
  const [chapters, setChapters] = useState<Array<{ building_id: string; label: string; t_sec: number }>>([])
  const [buildings, setBuildings] = useState<BuildingOut[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    Promise.all([fetchExterior().catch(() => null), adminApi.listBuildings()]).then(([ext, bs]) => {
      setBuildings(bs)
      if (ext) {
        setUrl(ext.url)
        setPoster(ext.poster)
        setChapters(ext.chapters ?? [])
      }
    })
  }, [])

  const setChapterForBuilding = (b: BuildingOut) => {
    const tSec = Math.round((videoRef.current?.currentTime ?? 0) * 10) / 10
    setChapters((prev) => {
      const rest = prev.filter((c) => c.building_id !== b.id)
      return [...rest, { building_id: b.id, label: b.name, t_sec: tSec }].sort((a, b2) => a.t_sec - b2.t_sec)
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setMsg(null)
    const body: ExteriorVideoConfig = { url, poster, chapters }
    await adminApi.setExterior(body)
    setMsg('Exterior video configuration saved')
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold">Exterior 3D Video</h2>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          <div className="rounded-xl overflow-hidden border border-white/10 bg-black aspect-video">
            <video ref={videoRef} src={url} poster={poster} controls className="w-full h-full" />
          </div>
          <div className="flex flex-wrap gap-2">
            {buildings.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setChapterForBuilding(b)}
                className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-medium"
              >
                Set chapter for {b.name}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSave} className="p-4 rounded-xl bg-neutral-900 border border-white/10 space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-neutral-400">Video URL</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
              required
            />
          </label>
          <label className="block space-y-1">
            <span className="text-neutral-400">Poster URL</span>
            <input
              value={poster}
              onChange={(e) => setPoster(e.target.value)}
              className="w-full rounded bg-neutral-800 px-2.5 py-1.5"
              required
            />
          </label>

          <div className="space-y-1.5">
            <div className="text-neutral-400 font-medium">Chapters ({chapters.length})</div>
            {chapters.map((ch) => (
              <div key={ch.building_id} className="flex items-center justify-between rounded bg-neutral-800 px-2.5 py-1.5">
                <span>{ch.label} ({ch.t_sec}s)</span>
                <button
                  type="button"
                  onClick={() => setChapters((prev) => prev.filter((c) => c.building_id !== ch.building_id))}
                  className="text-red-400 hover:text-red-300"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <button type="submit" className="w-full py-2 rounded bg-sky-600 hover:bg-sky-500 font-medium text-white">
            Save exterior video
          </button>
          {msg && <div className="text-emerald-400">{msg}</div>}
        </form>
      </div>
    </div>
  )
}
