import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchLevelOverview, fetchRoute, type PlaceOut } from '../api/client'
import { FrameViewer } from '../components/FrameViewer'
import { MiniMap } from '../components/MiniMap'
import { MoveOverlay } from '../components/MoveOverlay'
import { PerfHUD } from '../components/PerfHUD'
import { RoutePanel } from '../components/RoutePanel'
import { SearchPanel } from '../components/SearchPanel'
import { StreetViewHUD } from '../components/StreetViewHUD'
import { useStreetViewControls } from '../hooks/useStreetViewControls'
import { pickForwardMove } from '../lib/moveControls'
import { getMoves, type ComputedMove } from '../lib/moves'
import {
  frameUrlFor,
  globalImageCache,
  planPrefetch,
  prefetchUrl,
  thumbUrlFor,
} from '../lib/prefetch'
import { autoWalkIntervalMs, expandRouteNodes } from '../lib/routeWalk'
import { parseNodeId, useViewerStore } from '../store/useViewerStore'

export function StreetViewPage() {
  const { nodeId: routeNodeId } = useParams<{ nodeId: string }>()
  const {
    nodeId,
    pathCache,
    levels,
    viewerConfig,
    route,
    autoWalk,
    lastDir,
    loadingPath,
    error,
    loadInit,
    ensurePath,
    setNodeId,
    setRoute,
    setAutoWalk,
  } = useViewerStore()

  const [placesByLevel, setPlacesByLevel] = useState<Record<string, PlaceOut[]>>({})
  const [searchOpen, setSearchOpen] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  const prefetchAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    void loadInit()
  }, [loadInit])

  useEffect(() => {
    if (routeNodeId && routeNodeId !== nodeId) {
      void setNodeId(routeNodeId)
    }
  }, [routeNodeId, setNodeId])

  const parsed = nodeId ? parseNodeId(nodeId) : null
  const currentPath = parsed ? pathCache.get(parsed.pathId) : undefined
  const currentNode =
    currentPath && parsed ? currentPath.nodes[parsed.idx] : undefined
  const currentLevel = currentPath
    ? levels.find((l) => l.id === currentPath.level_id)
    : undefined

  // Load level overview places for nearest-place HUD label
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
  }, [currentPath, placesByLevel])

  // Prefetch on arrival
  useEffect(() => {
    if (!parsed || !currentPath) return
    prefetchAbortRef.current?.abort()
    const ctrl = new AbortController()
    prefetchAbortRef.current = ctrl

    globalImageCache.setMaxSize(viewerConfig.image_cache_size)
    const plan = planPrefetch(
      parsed.idx,
      lastDir,
      currentPath,
      pathCache,
      viewerConfig.prefetch_ahead,
    )

    for (const pid of plan.pathIdsToFetch) {
      void ensurePath(pid)
    }

    for (const url of plan.frameUrls) {
      void prefetchUrl(url, globalImageCache, ctrl.signal)
    }
    for (const url of plan.thumbUrls) {
      void prefetchUrl(url, globalImageCache, ctrl.signal)
    }

    return () => {
      ctrl.abort()
    }
  }, [nodeId, parsed?.idx, currentPath, lastDir, pathCache, viewerConfig, ensurePath])

  const moves = useMemo(() => {
    if (!currentPath || !parsed) return []
    return getMoves(currentPath, parsed.idx)
  }, [currentPath, parsed])

  const stepToNode = useCallback(
    async (targetNodeId: string, dirOverride?: 1 | -1, fromAutoWalk = false) => {
      if (!fromAutoWalk && useViewerStore.getState().autoWalk.playing) {
        setAutoWalk({ playing: false })
      }
      await setNodeId(targetNodeId, dirOverride)
      const updated = useViewerStore.getState().nodeId
      if (updated) {
        window.history.replaceState(null, '', `/v/${encodeURIComponent(updated)}`)
      }
    },
    [setNodeId, setAutoWalk],
  )

  const handleMove = useCallback(
    (m: ComputedMove) => {
      const dir: 1 | -1 = m.rw || m.k === 'back' ? -1 : 1
      void stepToNode(m.to, m.k === 'forward' ? 1 : m.k === 'back' ? -1 : dir)
    },
    [stepToNode],
  )

  // Auto-walk timer
  useEffect(() => {
    if (!autoWalk.playing || autoWalk.nodes.length === 0) return
    const nextIndex = autoWalk.index + 1
    if (nextIndex >= autoWalk.nodes.length) {
      setAutoWalk({ playing: false })
      return
    }
    const spacing = currentPath?.spacing_m ?? 0.6
    const delay = autoWalkIntervalMs(
      spacing,
      viewerConfig.autowalk_speed_mps,
      viewerConfig.autowalk_min_interval_ms,
    )
    const timer = window.setTimeout(() => {
      const target = autoWalk.nodes[nextIndex]
      setAutoWalk({ index: nextIndex })
      void stepToNode(target, undefined, true)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [
    autoWalk.playing,
    autoWalk.index,
    autoWalk.nodes,
    currentPath?.spacing_m,
    viewerConfig.autowalk_speed_mps,
    viewerConfig.autowalk_min_interval_ms,
    setAutoWalk,
    stepToNode,
  ])

  const canStepForward = useCallback(() => {
    const state = useViewerStore.getState()
    if (!state.nodeId) return null
    const p = parseNodeId(state.nodeId)
    if (!p) return null
    const path = state.pathCache.get(p.pathId)
    if (!path) return null
    const curMoves = getMoves(path, p.idx)
    const fwd = pickForwardMove(curMoves)
    return fwd ? fwd.to : null
  }, [])

  const { onTouchStart, onTouchEnd } = useStreetViewControls({
    moves,
    onMove: handleMove,
    onToggleAutoWalk: () => {
      if (!route || autoWalk.nodes.length === 0) return
      if (autoWalk.index >= autoWalk.nodes.length - 1) {
        setAutoWalk({ playing: true, index: 0 })
        void stepToNode(autoWalk.nodes[0], undefined, true)
      } else {
        setAutoWalk({ playing: !autoWalk.playing })
      }
    },
    onToggleMap: () => setMapOpen((v) => !v),
    onEscape: () => {
      setSearchOpen(false)
      setMapOpen(false)
    },
  })

  const nearestPlaceName = useMemo(() => {
    if (!currentNode || !currentPath || !currentLevel?.m_per_px) return null
    const places = placesByLevel[currentPath.level_id]
    if (!places || places.length === 0) return null
    const nx = Number(currentNode[1])
    const ny = Number(currentNode[2])
    let bestName: string | null = null
    let bestDist = Infinity
    for (const pl of places) {
      const distM = Math.hypot(pl.x - nx, pl.y - ny) * currentLevel.m_per_px
      if (distM <= viewerConfig.near_place_m && distM < bestDist) {
        bestDist = distM
        bestName = pl.name
      }
    }
    return bestName
  }, [currentNode, currentPath, currentLevel, placesByLevel, viewerConfig.near_place_m])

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

  if (!currentPath || !currentNode || !parsed || loadingPath) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-950 text-neutral-300 text-sm">
        Loading street view…
      </div>
    )
  }

  const frameUrl = frameUrlFor(currentPath, parsed.idx)
  const thumbUrl = thumbUrlFor(currentPath, parsed.idx)
  const heading = Number(currentNode[4])

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-black"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <FrameViewer
        frameUrl={frameUrl}
        thumbUrl={thumbUrl}
        crossfadeMs={viewerConfig.crossfade_ms}
        alt={`${currentPath.zone} ${currentPath.floor} view`}
      />

      {new URLSearchParams(window.location.search).get('perf') === '1' && <PerfHUD />}

      <StreetViewHUD
        path={currentPath}
        level={currentLevel}
        heading={heading}
        lastDir={lastDir}
        nearestPlaceName={nearestPlaceName}
        onToggleSearch={() => setSearchOpen((v) => !v)}
        onToggleMap={() => setMapOpen((v) => !v)}
      />

      <MoveOverlay
        moves={moves}
        holdIntervalMs={viewerConfig.hold_walk_interval_ms}
        onMove={handleMove}
        canStepForward={canStepForward}
        onStepNode={(id) => void stepToNode(id, 1)}
      />

      {searchOpen && (
        <div className="absolute top-16 right-3 z-40">
          <SearchPanel
            levels={levels}
            canNavigate={Boolean(nodeId)}
            onGoToNode={(id) => void stepToNode(id, 1)}
            onNavigateToPlace={(pl, accessible) => {
              if (!nodeId) return
              void fetchRoute(nodeId, pl.id, accessible)
                .then(async (r) => {
                  const walkNodes = expandRouteNodes(r)
                  await Promise.all(r.segments.map((s) => ensurePath(s.path_id)))
                  setRoute(r, walkNodes)
                })
                .catch((err) => {
                  window.alert(err instanceof Error ? err.message : 'No route found')
                })
            }}
            onClose={() => setSearchOpen(false)}
          />
        </div>
      )}

      {route && (
        <>
          {/* Current instruction banner */}
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-[90vw] sm:max-w-md">
            <div className="rounded-xl bg-emerald-950/90 border border-emerald-400/30 px-3.5 py-2 text-xs sm:text-sm text-emerald-100 shadow-lg backdrop-blur-sm text-center">
              {autoWalk.nodes.length > 0 && nodeId === autoWalk.nodes[autoWalk.nodes.length - 1]
                ? 'You have arrived'
                : (route.instructions[0]?.text ?? 'Follow route')}
            </div>
          </div>

          <div className="hidden sm:block absolute bottom-3 right-3 z-30">
            <RoutePanel
              route={route}
              currentNodeId={nodeId}
              playing={autoWalk.playing}
              arrived={
                autoWalk.nodes.length > 0 && nodeId === autoWalk.nodes[autoWalk.nodes.length - 1]
              }
              onTogglePlay={() => {
                if (autoWalk.nodes.length === 0) return
                if (autoWalk.index >= autoWalk.nodes.length - 1 && !autoWalk.playing) {
                  setAutoWalk({ playing: true, index: 0 })
                  void stepToNode(autoWalk.nodes[0], undefined, true)
                } else {
                  setAutoWalk({ playing: !autoWalk.playing })
                }
              }}
              onSelectStep={(id) => void stepToNode(id, 1)}
              onClear={() => setRoute(null, [])}
            />
          </div>

          <div className="sm:hidden absolute top-28 right-3 z-30">
            <RoutePanel
              route={route}
              currentNodeId={nodeId}
              playing={autoWalk.playing}
              arrived={
                autoWalk.nodes.length > 0 && nodeId === autoWalk.nodes[autoWalk.nodes.length - 1]
              }
              onTogglePlay={() => {
                if (autoWalk.nodes.length === 0) return
                if (autoWalk.index >= autoWalk.nodes.length - 1 && !autoWalk.playing) {
                  setAutoWalk({ playing: true, index: 0 })
                  void stepToNode(autoWalk.nodes[0], undefined, true)
                } else {
                  setAutoWalk({ playing: !autoWalk.playing })
                }
              }}
              onSelectStep={(id) => void stepToNode(id, 1)}
              onClear={() => setRoute(null, [])}
            />
          </div>
        </>
      )}

      <MiniMap
        currentLevel={currentLevel}
        currentPath={currentPath}
        nodeX={Number(currentNode[1])}
        nodeY={Number(currentNode[2])}
        heading={heading}
        expanded={mapOpen}
        onToggleExpand={() => setMapOpen((v) => !v)}
        onJumpToNode={(id) => {
          setMapOpen(false)
          void stepToNode(id, 1)
        }}
        route={route}
        levels={levels}
      />
    </div>
  )
}
