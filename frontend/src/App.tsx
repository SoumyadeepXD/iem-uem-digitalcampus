import { useEffect } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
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
      <Link
        to={`/v/${entryNode}`}
        className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium transition"
      >
        Start walking
      </Link>
    </div>
  )
}

function ViewerPlaceholder() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-950 text-neutral-100">
      <p>Street View</p>
    </div>
  )
}

function AdminPlaceholder() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-950 text-neutral-100">
      <p>Admin Tool (Phase 5)</p>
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
        <Route path="/v/:nodeId" element={<ViewerPlaceholder />} />
        <Route path="/admin/*" element={<AdminPlaceholder />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
