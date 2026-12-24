import { useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { AdminBuildingsPage } from './pages/admin/AdminBuildingsPage'
import { AdminLayout } from './pages/admin/AdminLayout'
import { AdminLevelsPage } from './pages/admin/AdminLevelsPage'
import { AdminLinksPage } from './pages/admin/AdminLinksPage'
import { AdminPathEditorPage } from './pages/admin/AdminPathEditorPage'
import { AdminPlacesPage } from './pages/admin/AdminPlacesPage'
import { AdminScanPage } from './pages/admin/AdminScanPage'
import { AdminValidatePage } from './pages/admin/AdminValidatePage'
import { StreetViewPage } from './pages/StreetViewPage'
import { useViewerStore } from './store/useViewerStore'

function HomePlaceholder() {
  const { startNode, loadInit } = useViewerStore()
  useEffect(() => {
    void loadInit()
  }, [loadInit])

  const entryNode = startNode ?? 'outdoor_na_path01:0000'
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-neutral-950 text-neutral-100">
      <h1 className="text-3xl font-bold tracking-tight">CampusTwin</h1>
      <p className="text-neutral-400 text-sm">Campus Street-View Walkthrough</p>
      <div className="flex items-center gap-3">
        <Link
          to={`/v/${entryNode}`}
          className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium transition"
        >
          Start walking
        </Link>
        <Link
          to="/admin"
          className="px-4 py-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-sm transition"
        >
          Admin
        </Link>
      </div>
    </div>
  )
}

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-neutral-950 text-neutral-100">
      <h1 className="text-2xl font-semibold">404 — Page not found</h1>
      <Link
        to="/"
        className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-sm"
      >
        Go home
      </Link>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePlaceholder />} />
        <Route path="/v/:nodeId" element={<StreetViewPage />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/levels" replace />} />
          <Route path="levels" element={<AdminLevelsPage />} />
          <Route path="scan" element={<AdminScanPage />} />
          <Route path="paths/:pathId" element={<AdminPathEditorPage />} />
          <Route path="links" element={<AdminLinksPage />} />
          <Route path="places" element={<AdminPlacesPage />} />
          <Route path="buildings" element={<AdminBuildingsPage />} />
          <Route path="validate" element={<AdminValidatePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
