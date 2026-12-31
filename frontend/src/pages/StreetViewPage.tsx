import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchLevelOverview, fetchRoute, type PlaceOut } from '../api/client'
import { EngineCanvas } from '../components/EngineCanvas'
import { MiniMap } from '../components/MiniMap'
import { MoveOverlay } from '../components/MoveOverlay'
import { PerfHUD } from '../components/PerfHUD'
import { RoutePanel } from '../components/RoutePanel'
import { SearchPanel } from '../components/SearchPanel'
import { StreetViewHUD } from '../components/StreetViewHUD'
import { globalEngine } from '../engine/engine'
import { useStreetViewControls } from '../hooks/useStreetViewControls'
import type { ComputedMove } from '../lib/moves'
import { useViewerStore } from '../store/useViewerStore'

export function StreetViewPage() {
  const { nodeId: routeNodeId } = useParams<{ nodeId: string }>()
  const { levels, viewerConfig, loadInit } = useViewerStore()

  const nodeSnap = useSyncExternalStore(
    useCallback((cb) => globalEngine.subscribe('node', cb), []),
    () => globalEngine.getNodeSnapshot(),
  )
  const moves = useSyncExternalStore(
    useCallback((cb) => globalEngine.subscribe('moves', cb), []),
    () => globalEngine.getMovesSnapshot(),
  )
  const buffering = useSyncExternalStore(
    useCallback((cb) => globalEngine.subscribe('buffering', cb), []),
    () => globalEngine.isBuffering(),
  )
  const routeStatus = useSyncExternalStore(
    useCallback((cb) => globalEngine.subscribe('route', cb), []),
    () => globalEngine.getRouteStatus(),
  )

  const [placesByLevel, setPlacesByLevel] = useState<Record<string, PlaceOut[]>>({})
  const [searchOpen, setSearchOpen] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void loadInit()
  }, [loadInit])

  useEffect(() => {
    globalEngine.configure(viewerConfig)
  }, [viewerConfig])

  useEffect(() => {
    if (!routeNodeId) return
    let cancelled = false
    setError(null)
    globalEngine.goTo(routeNodeId).catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed to load node')
      }
    })
    return () => {
      cancelled = true
    }
  }, [routeNodeId])

  const currentPath = nodeSnap?.path
  const currentLevel = currentPath
    ? levels.find((l) => l.id === currentPath.level_id)
    : undefined

  useEffect(() => {
    if (!currentPath) return
    const lvlId = currentPath.level_id
    if (placesByLevel[lvlId]) return
    let cancelled = false
    fetchLevelOverview(lvlId)
      .then((ov) => {
        if (!cancelled) {
          setPlacesByLevel((prev) => ({ ...prev, [lvlId]: ov.places }))
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [currentPath?.level_id, placesByLevel])

  const handleMove = useCallback((m: ComputedMove) => {
    if (m.k === 'forward') {
      globalEngine.step(1)
    } else if (m.k === 'back' && m.rw) {
      globalEngine.step(-1)
    } else {
      void globalEngine.take(m)
    }
  }, [])

  const { onTouchStart, onTouchEnd } = useStreetViewControls({
    moves,
    onMove: handleMove,
    onToggleAutoWalk: () => {
      if (!routeStatus.route) return
      if (routeStatus.playing) globalEngine.pause()
      else if (routeStatus.arrived) void globalEngine.playRoute(routeStatus.route, routeStatus.speedMultiplier)
      else globalEngine.resume()
    },
    onToggleMap: () => setMapOpen((v) => !v),
    onEscape: () => {
      setSearchOpen(false)
      setMapOpen(false)
    },
  })

  const nearestPlaceName = useMemo(() => {
    if (!nodeSnap || !currentPath || !currentLevel?.m_per_px) return null
    const places = placesByLevel[currentPath.level_id]
    if (!places || places.length === 0) return null
    let bestName: string | null = null
    let bestDist = Infinity
    for (const pl of places) {
      const distM = Math.hypot(pl.x - nodeSnap.x, pl.y - nodeSnap.y) * currentLevel.m_per_px
      if (distM <= viewerConfig.nearest_place_m && distM < bestDist) {
        bestDist = distM
        bestName = pl.name
      }
    }
    return bestName
  }, [nodeSnap, currentPath, currentLevel, placesByLevel, viewerConfig.nearest_place_m])

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-neutral-950 text-neutral-100">
        <p className="text-red-400 text-sm">{error}</p>
        <Link
          to="/"
          className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-sm"
        >
          Back to campus map
        </Link>
      </div>
    )
  }

  if (!nodeSnap || !currentPath) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-950 text-neutral-300 text-sm">
        Loading street view…
      </div>
    )
  }

  const showPerf = new URLSearchParams(window.location.search).get('perf') === '1'

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-black"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <EngineCanvas
        nodeId={nodeSnap.nodeId}
        buffering={buffering}
        ariaLabel={`${currentPath.zone} ${currentPath.floor} view`}
      />

      {showPerf && <PerfHUD />}

      <StreetViewHUD
        path={currentPath}
        level={currentLevel}
        heading={nodeSnap.heading}
        lastDir={nodeSnap.dir}
        nearestPlaceName={nearestPlaceName}
        onToggleSearch={() => setSearchOpen((v) => !v)}
        onToggleMap={() => setMapOpen((v) => !v)}
      />

      <MoveOverlay
        moves={moves}
        onMove={handleMove}
        onStartWalk={(dir) => globalEngine.startWalk(dir)}
        onStopWalk={() => globalEngine.stopWalk()}
      />

      {searchOpen && (
        <div className="absolute top-16 right-3 z-40">
          <SearchPanel
            levels={levels}
            canNavigate={Boolean(nodeSnap.nodeId)}
            onGoToNode={(id) => void globalEngine.goTo(id, 1)}
            onNavigateToPlace={(pl, accessible) => {
              void fetchRoute(nodeSnap.nodeId, pl.id, accessible)
                .then((r) => globalEngine.playRoute(r, 1))
                .catch((err) => {
                  window.alert(err instanceof Error ? err.message : 'No route found')
                })
            }}
            onClose={() => setSearchOpen(false)}
          />
        </div>
      )}

      {routeStatus.route && (
        <>
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-[90vw] sm:max-w-md">
            <div className="rounded-xl bg-emerald-950/90 border border-emerald-400/30 px-3.5 py-2 text-xs sm:text-sm text-emerald-100 shadow-lg backdrop-blur-sm text-center">
              {routeStatus.arrived
                ? 'You have arrived'
                : (routeStatus.route.instructions[routeStatus.legIndex]?.text ??
                  routeStatus.route.instructions[0]?.text ??
                  'Follow route')}
            </div>
          </div>

          <div className="hidden sm:block absolute bottom-3 right-3 z-30">
            <RoutePanel
              route={routeStatus.route}
              currentNodeId={nodeSnap.nodeId}
              playing={routeStatus.playing}
              arrived={routeStatus.arrived}
              onTogglePlay={() => {
                if (routeStatus.playing) globalEngine.pause()
                else if (routeStatus.arrived && routeStatus.route) {
                  void globalEngine.playRoute(routeStatus.route, routeStatus.speedMultiplier)
                } else {
                  globalEngine.resume()
                }
              }}
              onSelectStep={(id) => {
                globalEngine.pause()
                void globalEngine.goTo(id, 1)
              }}
              onClear={() => globalEngine.clearRoute()}
            />
          </div>

          <div className="sm:hidden absolute top-28 right-3 z-30">
            <RoutePanel
              route={routeStatus.route}
              currentNodeId={nodeSnap.nodeId}
              playing={routeStatus.playing}
              arrived={routeStatus.arrived}
              onTogglePlay={() => {
                if (routeStatus.playing) globalEngine.pause()
                else if (routeStatus.arrived && routeStatus.route) {
                  void globalEngine.playRoute(routeStatus.route, routeStatus.speedMultiplier)
                } else {
                  globalEngine.resume()
                }
              }}
              onSelectStep={(id) => {
                globalEngine.pause()
                void globalEngine.goTo(id, 1)
              }}
              onClear={() => globalEngine.clearRoute()}
            />
          </div>
        </>
      )}

      <MiniMap
        currentLevel={currentLevel}
        currentPath={currentPath}
        nodeX={nodeSnap.x}
        nodeY={nodeSnap.y}
        heading={nodeSnap.heading}
        expanded={mapOpen}
        onToggleExpand={() => setMapOpen((v) => !v)}
        onJumpToNode={(id) => {
          setMapOpen(false)
          void globalEngine.goTo(id, 1)
        }}
        route={routeStatus.route}
        levels={levels}
      />
    </div>
  )
}
