import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { adminApi, type ValidationReport } from '../../api/adminClient'

export function AdminValidatePage() {
  const [report, setReport] = useState<ValidationReport | null>(null)
  const [loading, setLoading] = useState(false)

  const run = async () => {
    setLoading(true)
    try {
      setReport(await adminApi.validate())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void run()
  }, [])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Campus Validation</h2>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white"
        >
          {loading ? 'Validating…' : 'Re-run validation'}
        </button>
      </div>

      {report && (
        <>
          <div
            className={`p-3 rounded-xl border text-xs font-medium ${
              report.ok
                ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-200'
                : 'bg-amber-950/50 border-amber-500/30 text-amber-200'
            }`}
          >
            {report.ok
              ? 'All checks passed! Campus graph is clean and connected.'
              : `${(report.issues ?? []).length} issue(s) found`}
          </div>

          {(report.issues ?? []).length > 0 && (
            <div className="space-y-2">
              {(report.issues ?? []).map((issue, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-900 border border-white/10 text-xs"
                >
                  <div>
                    <span className="px-2 py-0.5 rounded bg-neutral-800 text-amber-300 mr-2">
                      {issue.kind}
                    </span>
                    <span>{issue.message}</span>
                  </div>
                  <Link
                    to={issue.editor_path}
                    className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-sky-300 shrink-0"
                  >
                    Fix →
                  </Link>
                </div>
              ))}
            </div>
          )}

          {(report.unreachable_places ?? []).length > 0 && (
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200">
              Unreachable places from largest component: {(report.unreachable_places ?? []).join(', ')}
            </div>
          )}

          <div className="p-3 rounded-xl bg-neutral-900 border border-white/10 text-xs space-y-1">
            <div className="font-semibold">Connected Components ({(report.components ?? []).length})</div>
            {(report.components ?? []).map((comp, i) => (
              <div key={i} className="text-neutral-400">
                Component {i + 1} ({comp.length} paths): {comp.join(', ')}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
