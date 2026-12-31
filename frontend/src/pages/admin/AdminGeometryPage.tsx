import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adminApi, type JobOut, type PathAdminOut } from '../../api/adminClient'
import type { LevelOut } from '../../api/client'
import { computeLevelProgress, isRoomPathId, sortNeedsGeometry } from '../../lib/geometryQueue'

export function AdminGeometryPage() {
  const navigate = useNavigate()
  const [paths, setPaths] = useState<PathAdminOut[]>([])
  const [levels, setLevels] = useState<LevelOut[]>([])
  const [jobs, setJobs] = useState<JobOut[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  const refresh = async () => {
    const [ps, lvls, js] = await Promise.all([
      adminApi.listPaths(1),
      adminApi.listLevels(),
      adminApi.listJobs('process_path'),
    ])
    setPaths(ps)
    setLevels(lvls)
    setJobs(js)
  }

  useEffect(() => {
    void refresh()
  }, [])

  const hasActiveJob = jobs.some((j) => j.status === 'queued' || j.status === 'running')
  useEffect(() => {
    if (!hasActiveJob) return
    const id = window.setInterval(() => {
      void adminApi.listJobs('process_path').then(setJobs)
    }, 1500)
    return () => window.clearInterval(id)
  }, [hasActiveJob])

  const orderedNeeds = useMemo(() => sortNeedsGeometry(paths), [paths])

  const doneCount = paths.length - orderedNeeds.length
  const latestJobByPath = useMemo(() => {
    const map = new Map<string, JobOut>()
    for (const j of jobs) {
      if (!map.has(j.target)) map.set(j.target, j)
    }
    return map
  }, [jobs])

  const groupedByLevel = useMemo(() => {
    const levelMap = new Map(levels.map((l) => [l.id, l]))
    const groups = new Map<string, PathAdminOut[]>()
    for (const p of paths) {
      const list = groups.get(p.level_id) ?? []
      list.push(p)
      groups.set(p.level_id, list)
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([lvlId, list]) => {
        const stats = computeLevelProgress(list)
        return {
          level: levelMap.get(lvlId),
          levelId: lvlId,
          needs: sortNeedsGeometry(list),
          total: stats.total,
          published: stats.published,
        }
      })
  }, [paths, levels])

  const handlePublishReady = async (levelId: string) => {
    setMsg(null)
    try {
      const res = await adminApi.publishReadyOnLevel(levelId)
      setMsg(`Published ${res.count} ready paths on ${levelId}`)
      await refresh()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to publish')
    }
  }

  const handlePublishAll = async () => {
    setMsg(null)
    try {
      const res = await adminApi.publishAllReady()
      setMsg(`Published ${res.count} ready paths across all calibrated levels`)
      await refresh()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to publish')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Geometry queue</h2>
          <p className="text-xs text-neutral-400" data-testid="geometry-progress">
            {doneCount} of {paths.length} done ({orderedNeeds.length} remaining)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePublishAll()}
            className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white"
          >
            Publish all ready paths
          </button>
          {orderedNeeds.length > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/admin/paths/${orderedNeeds[0].id}`)}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
            >
              Open next ({orderedNeeds[0].id})
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-neutral-900 border border-white/15 text-xs text-emerald-300">
          {msg}
        </div>
      )}

      {jobs.filter((j) => j.status === 'queued' || j.status === 'running').length > 0 && (
        <div className="p-3 rounded-xl bg-neutral-900 border border-sky-500/30 space-y-2 text-xs">
          <div className="font-semibold text-sky-300">Active reprocess jobs</div>
          {jobs
            .filter((j) => j.status === 'queued' || j.status === 'running')
            .map((j) => (
              <div key={j.id} className="space-y-1">
                <div className="flex justify-between">
                  <span>{j.target}</span>
                  <span>{j.status} · {Math.round(j.progress * 100)}% — {j.message}</span>
                </div>
                <div className="h-1.5 rounded bg-neutral-800 overflow-hidden">
                  <div className="h-full bg-sky-500" style={{ width: `${Math.round(j.progress * 100)}%` }} />
                </div>
              </div>
            ))}
        </div>
      )}

      <div className="space-y-4">
        {groupedByLevel.map((g) => (
          <div key={g.levelId} className="rounded-xl bg-neutral-900 border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">
                  {g.level?.name ?? g.levelId}{' '}
                  <span className="text-xs font-normal text-neutral-400">
                    ({g.total - g.needs.length}/{g.total} drawn · {g.published} published)
                  </span>
                </div>
                {!g.level?.m_per_px && (
                  <div className="text-xs text-amber-400">
                    Scale m_per_px is null — calibrate on Levels before publishing
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={!g.level?.m_per_px}
                onClick={() => void handlePublishReady(g.levelId)}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 text-xs font-medium text-white"
              >
                Publish all ready paths on this level
              </button>
            </div>

            {g.needs.length > 0 ? (
              <div className="divide-y divide-white/10 text-xs">
                {g.needs.map((p) => {
                  const job = latestJobByPath.get(p.id)
                  return (
                    <div key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            isRoomPathId(p.id) ? 'bg-amber-900/60 text-amber-200' : 'bg-sky-900/60 text-sky-200'
                          }`}
                        >
                          {isRoomPathId(p.id) ? 'room' : 'corridor'}
                        </span>
                        <span className="font-mono">{p.id}</span>
                        <span className="text-neutral-400">
                          {p.label_start} → {p.label_end}
                        </span>
                        {job && (
                          <span className="text-neutral-400">
                            [{job.status} {Math.round(job.progress * 100)}%]
                          </span>
                        )}
                      </div>
                      <Link
                        to={`/admin/paths/${p.id}`}
                        className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-white"
                      >
                        Edit geometry
                      </Link>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="text-xs text-emerald-400">All paths on this level have geometry.</div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
