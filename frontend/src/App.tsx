import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { HeroHomePage } from './home/HeroHomePage'

const MapPage = lazy(() => import('./home/HomePage').then((m) => ({ default: m.HomePage })))
const StreetViewPage = lazy(() =>
  import('./pages/StreetViewPage').then((m) => ({ default: m.StreetViewPage })),
)
const AdminLayout = lazy(() =>
  import('./pages/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })),
)
const AdminLevelsPage = lazy(() =>
  import('./pages/admin/AdminLevelsPage').then((m) => ({ default: m.AdminLevelsPage })),
)
const AdminScanPage = lazy(() =>
  import('./pages/admin/AdminScanPage').then((m) => ({ default: m.AdminScanPage })),
)
const AdminGeometryPage = lazy(() =>
  import('./pages/admin/AdminGeometryPage').then((m) => ({ default: m.AdminGeometryPage })),
)
const AdminPathEditorPage = lazy(() =>
  import('./pages/admin/AdminPathEditorPage').then((m) => ({ default: m.AdminPathEditorPage })),
)
const AdminLinksPage = lazy(() =>
  import('./pages/admin/AdminLinksPage').then((m) => ({ default: m.AdminLinksPage })),
)
const AdminLinkVideoPage = lazy(() =>
  import('./pages/admin/AdminLinkVideoPage').then((m) => ({ default: m.AdminLinkVideoPage })),
)
const AdminPlacesPage = lazy(() =>
  import('./pages/admin/AdminPlacesPage').then((m) => ({ default: m.AdminPlacesPage })),
)
const AdminBuildingsPage = lazy(() =>
  import('./pages/admin/AdminBuildingsPage').then((m) => ({ default: m.AdminBuildingsPage })),
)
const AdminExteriorPage = lazy(() =>
  import('./pages/admin/AdminExteriorPage').then((m) => ({ default: m.AdminExteriorPage })),
)
const AdminValidatePage = lazy(() =>
  import('./pages/admin/AdminValidatePage').then((m) => ({ default: m.AdminValidatePage })),
)

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-[#26323C] text-[#EEF1F3]">
      <h1 className="ct-display text-[28px] font-light">404 — Page not found</h1>
      <Link
        to="/"
        className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-5 rounded-[14px] text-[#EEF1F3] text-[15px] flex items-center"
      >
        Back to the campus video
      </Link>
    </div>
  )
}

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#26323C] text-[#C9D1D8] text-[15px]">
      Loading…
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
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[900] px-4 py-2 rounded-full ct-ceramic text-[#EEF1F3] text-[13px]"
        >
          You're offline. Frames you've already seen still work.
        </div>
      )}
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HeroHomePage />} />
          <Route path="/map" element={<MapPage />} />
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
      </Suspense>
    </BrowserRouter>
  )
}
