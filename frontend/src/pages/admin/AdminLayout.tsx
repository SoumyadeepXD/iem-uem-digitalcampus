import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { adminApi, getAdminToken, setAdminToken } from '../../api/adminClient'

export function AdminLayout() {
  const [authed, setAuthed] = useState(Boolean(getAdminToken()))
  const [tokenInput, setTokenInput] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError(null)
    setBusy(true)
    setAdminToken(tokenInput)
    try {
      await adminApi.listLevels()
      setAuthed(true)
    } catch (err) {
      setAdminToken('')
      setAuthError(err instanceof Error ? err.message : 'Invalid token')
    } finally {
      setBusy(false)
    }
  }

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-950 p-4 text-neutral-100">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl bg-neutral-900 border border-white/15 p-6 space-y-4 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold">CampusTwin Admin</h1>
            <Link to="/" className="text-xs text-sky-400 hover:text-sky-300">
              Home
            </Link>
          </div>
          <p className="text-xs text-neutral-400">
            Enter ADMIN_TOKEN (stored in memory only).
          </p>
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Admin token"
            aria-label="Admin token"
            required
            className="w-full rounded-lg bg-neutral-800 border border-white/10 px-3 py-2 text-sm text-white outline-none focus:ring-2 focus:ring-sky-500"
          />
          {authError && <p className="text-xs text-red-400">{authError}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-sm font-medium text-white"
          >
            {busy ? 'Verifying…' : 'Sign in'}
          </button>
        </form>
      </div>
    )
  }

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1.5 rounded-lg text-xs font-medium transition ${
      isActive ? 'bg-sky-600 text-white' : 'text-neutral-300 hover:bg-neutral-800'
    }`

  return (
    <div className="min-h-screen flex flex-col bg-neutral-950 text-neutral-100">
      <header className="border-b border-white/10 bg-neutral-900/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Link to="/" className="text-sm font-bold text-sky-400">
            CampusTwin
          </Link>
          <nav className="flex items-center gap-1 flex-wrap" aria-label="Admin navigation">
            <NavLink to="/admin/levels" className={navClass}>
              Levels
            </NavLink>
            <NavLink to="/admin/scan" className={navClass}>
              Scan & Paths
            </NavLink>
            <NavLink to="/admin/geometry" className={navClass}>
              Geometry queue
            </NavLink>
            <NavLink to="/admin/links" className={navClass}>
              Links
            </NavLink>
            <NavLink to="/admin/link-video" className={navClass}>
              Link by video
            </NavLink>
            <NavLink to="/admin/places" className={navClass}>
              Places
            </NavLink>
            <NavLink to="/admin/buildings" className={navClass}>
              Buildings
            </NavLink>
            <NavLink to="/admin/exterior" className={navClass}>
              Exterior
            </NavLink>
            <NavLink to="/admin/validate" className={navClass}>
              Validate
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {statusMsg && <span className="text-xs text-emerald-400">{statusMsg}</span>}
          <button
            type="button"
            onClick={async () => {
              const r = await adminApi.rebuild()
              if (r.ok) setStatusMsg('Graph rebuilt')
            }}
            className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs"
          >
            Rebuild
          </button>
          <button
            type="button"
            onClick={async () => {
              const r = await adminApi.backupNow()
              if (r.ok) setStatusMsg('Backup saved')
            }}
            className="px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-xs text-white"
          >
            Backup now
          </button>
          <button
            type="button"
            onClick={async () => {
              const r = await adminApi.exportSeed()
              if (r.ok) setStatusMsg('Seed exported')
            }}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs text-white"
          >
            Export Seed
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminToken('')
              setAuthed(false)
            }}
            className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-300"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 max-w-7xl w-full mx-auto">
        <Outlet />
      </main>
    </div>
  )
}
