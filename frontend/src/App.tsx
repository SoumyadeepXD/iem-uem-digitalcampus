import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { AdminBuildingsPage } from './pages/admin/AdminBuildingsPage'
import { AdminExteriorPage } from './pages/admin/AdminExteriorPage'
import { AdminGeometryPage } from './pages/admin/AdminGeometryPage'
import { AdminLayout } from './pages/admin/AdminLayout'
import { AdminLevelsPage } from './pages/admin/AdminLevelsPage'
import { AdminLinkVideoPage } from './pages/admin/AdminLinkVideoPage'
import { AdminLinksPage } from './pages/admin/AdminLinksPage'
import { AdminPathEditorPage } from './pages/admin/AdminPathEditorPage'
import { AdminPlacesPage } from './pages/admin/AdminPlacesPage'
import { AdminScanPage } from './pages/admin/AdminScanPage'
import { AdminValidatePage } from './pages/admin/AdminValidatePage'
import { HomePage } from './pages/HomePage'
import { StreetViewPage } from './pages/StreetViewPage'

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
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  )

  useEffect(() => {
    const onOffline = () => setOffline(true)
    const onOnline = () => setOffline(false)
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  const baseUrl =
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'

  return (
    <BrowserRouter basename={baseUrl}>
      {offline && (
        <div
          role="status"
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[900] px-3.5 py-1.5 rounded-full bg-amber-900/95 border border-amber-400/40 text-amber-100 text-xs shadow-lg"
        >
          Offline — cached views only
        </div>
      )}
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/v/:nodeId" element={<StreetViewPage />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/levels" replace />} />
          <Route path="levels" element={<AdminLevelsPage />} />
          <Route path="scan" element={<AdminScanPage />} />
          <Route path="geometry" element={<AdminGeometryPage />} />
          <Route path="paths/:pathId" element={<AdminPathEditorPage />} />
          <Route path="links" element={<AdminLinksPage />} />
          <Route path="link-video" element={<AdminLinkVideoPage />} />
          <Route path="places" element={<AdminPlacesPage />} />
          <Route path="buildings" element={<AdminBuildingsPage />} />
          <Route path="exterior" element={<AdminExteriorPage />} />
          <Route path="validate" element={<AdminValidatePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
