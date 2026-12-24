import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { adminApi, type PathAdminOut } from '../../api/adminClient'

export function AdminScanPage() {
  const [paths, setPaths] = useState<PathAdminOut[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [scanning, setScanning] = useState(false)

  const refresh = async () => {
    setPaths(await adminApi.listPaths(1))
  }

  useEffect(() => {
    void refresh()
  }, [])

  const handleScan = async () => {
    setScanning(true)
    try {
      const res = await adminApi.scanRaw()
      setWarnings(res.warnings)
      await refresh()
    } finally {
      setScanning(false)
    }
  }

  const togglePublish = async (p: PathAdminOut) => {
    const next = p.status === 'published' ? 'processed' : 'published'
    await adminApi.updatePath(p.id, { status: next })
    await refresh()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Raw Scan & Paths</h2>
        <button
          type="button"
          onClick={() => void handleScan()}
          disabled={scanning}
          className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-medium text-white"
        >
          {scanning ? 'Scanning…' : 'Scan /raw folder'}
        </button>
      </div>

      {warnings.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/30 text-xs text-amber-200 space-y-1">
          <div className="font-semibold">Scan warnings</div>
          {warnings.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-900 text-neutral-400">
            <tr>
              <th className="p-3">Path ID</th>
              <th className="p-3">Level</th>
              <th className="p-3">Labels</th>
              <th className="p-3">Length</th>
              <th className="p-3">Version</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {paths.map((p) => (
              <tr key={p.id} className="hover:bg-neutral-900/50">
                <td className="p-3 font-medium text-white">{p.id}</td>
                <td className="p-3 text-neutral-300">{p.level_id}</td>
                <td className="p-3 text-neutral-300">
                  {p.label_start} → {p.label_end}
                </td>
                <td className="p-3 text-neutral-300">{p.length_m.toFixed(1)} m</td>
                <td className="p-3 text-neutral-300">v{p.version}</td>
                <td className="p-3">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      p.status === 'published'
                        ? 'bg-emerald-900/70 text-emerald-200'
                        : p.status === 'processed'
                          ? 'bg-sky-900/70 text-sky-200'
                          : 'bg-neutral-800 text-neutral-300'
                    }`}
                  >
                    {p.status}
                  </span>
                </td>
                <td className="p-3 flex items-center gap-2">
                  <Link
                    to={`/admin/paths/${encodeURIComponent(p.id)}`}
                    className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-sky-300"
                  >
                    Edit
                  </Link>
                  {p.version > 0 && (
                    <button
                      type="button"
                      onClick={() => void togglePublish(p)}
                      className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
                    >
                      {p.status === 'published' ? 'Unpublish' : 'Publish'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
