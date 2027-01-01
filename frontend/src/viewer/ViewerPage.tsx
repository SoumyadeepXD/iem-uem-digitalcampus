import { ArrowLeft, HelpCircle, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  fetchLevelOverview,
  fetchPlace,
  fetchRoute,
  type LevelOut,
  type PlaceOut,
  type RouteResponse,
} from '../api/client'
import { EngineCanvas } from '../components/EngineCanvas'
import { MiniMap } from '../components/MiniMap'
import { PerfHUD } from '../components/PerfHUD'
import { globalEngine } from '../engine/engine'
import { useStreetViewControls } from '../hooks/useStreetViewControls'
import type { ComputedMove } from '../lib/moves'
import { RouteBanner } from '../route/RouteBanner'
import { RouteSheet } from '../route/RouteSheet'
import { PlaceSheet } from '../search/PlaceSheet'
import { SearchBar } from '../search/SearchBar'
import { useViewerStore } from '../store/useViewerStore'
import { FloorPlate } from '../ui/FloorPlate'
import { formatFloorNumeral } from '../ui/buildingColors'
import { Sheet } from '../ui/Sheet'
import { DoorSigns } from './DoorSigns'
import { FirstRunHint } from './FirstRunHint'
import { FloorDecals } from './FloorDecals'
import { HelpOverlay } from './HelpOverlay'
import { LevelsChip } from './LevelsChip'
import { WalkPad } from './WalkPad'

function readSessionFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeSessionFlag(key: string) {
  try {
    sessionStorage.setItem(key, '1')
  } catch {
    // ignore
  }
}

export function ViewerPage() {
  const { nodeId: routeNodeId } = useParams<{ nodeId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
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
  const [helpOpen, setHelpOpen] = useState(false)
  const [selectedPlace, setSelectedPlace] = useState<PlaceOut | null>(null)
  const [routeDest, setRouteDest] = useState<PlaceOut | null>(null)
  const [routeSheetOpen, setRouteSheetOpen] = useState(false)
  const [previewRoute, setPreviewRoute] = useState<RouteResponse | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState<string | null>(null)
  const [accessible, setAccessible] = useState(false)
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2 | 3>(1)
  const [cruise, setCruise] = useState(false)
  const [topBarDimmed, setTopBarDimmed] = useState(false)
  const [showHint, setShowHint] = useState(() => !readSessionFlag('ct_hint_seen'))
  const [showRotateHint, setShowRotateHint] = useState(false)
  const [announcement, setAnnouncement] = useState('')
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
        setError(err instanceof Error ? err.message : 'This frame failed to load.')
      }
    })
    return () => {
      cancelled = true
    }
  }, [routeNodeId])

  // Support ?dest=<placeId> deep-link to open Directions
  useEffect(() => {
    const destId = searchParams.get('dest')
    if (!destId || !nodeSnap) return
    let cancelled = false
    fetchPlace(destId)
      .then((pl) => {
        if (cancelled) return
        setRouteDest(pl)
        setRouteSheetOpen(true)
        setSearchParams({}, { replace: true })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [searchParams, nodeSnap, setSearchParams])

  // Fetch route when RouteSheet is open
  useEffect(() => {
    if (!routeSheetOpen || !routeDest || !nodeSnap) return
    let cancelled = false
    setRouteLoading(true)
    setRouteError(null)
    fetchRoute(nodeSnap.nodeId, routeDest.id, accessible)
      .then((r) => {
        if (!cancelled) setPreviewRoute(r)
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewRoute(null)
          setRouteError(err instanceof Error ? err.message : 'No route found')
        }
      })
      .finally(() => {
        if (!cancelled) setRouteLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [routeSheetOpen, routeDest, accessible, nodeSnap?.nodeId])

  // Portrait phone one-time rotate hint
  useEffect(() => {
    if (readSessionFlag('ct_rotate_seen')) return
    if (typeof window !== 'undefined' && window.innerHeight > window.innerWidth && window.innerWidth < 640) {
      setShowRotateHint(true)
      writeSessionFlag('ct_rotate_seen')
      const t = window.setTimeout(() => setShowRotateHint(false), 4500)
      return () => window.clearTimeout(t)
    }
  }, [])

  // Top bar fades to 40% after 3s of walking
  useEffect(() => {
    const walking = nodeSnap?.mode === 'walking' || nodeSnap?.mode === 'autowalk' || cruise
    if (!walking) {
      setTopBarDimmed(false)
      return
    }
    const t = window.setTimeout(() => setTopBarDimmed(true), 3000)
    return () => window.clearTimeout(t)
  }, [nodeSnap?.mode, cruise])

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

  const nearestPlace = useMemo(() => {
    if (!nodeSnap || !currentPath || !currentLevel?.m_per_px) return null
    const places = placesByLevel[currentPath.level_id]
    if (!places || places.length === 0) return null
    let best: { name: string; distM: number } | null = null
    for (const pl of places) {
      const distM = Math.hypot(pl.x - nodeSnap.x, pl.y - nodeSnap.y) * currentLevel.m_per_px
      if (distM <= viewerConfig.nearest_place_m && (!best || distM < best.distM)) {
        best = { name: pl.name, distM }
      }
    }
    return best
  }, [nodeSnap, currentPath, currentLevel, placesByLevel, viewerConfig.nearest_place_m])

  // Polite live-region announcement debounced 1s and suppressed during continuous walk
  useEffect(() => {
    if (!nodeSnap || !currentPath) return
    if (nodeSnap.mode === 'walking' || nodeSnap.mode === 'autowalk' || cruise) return
    const t = window.setTimeout(() => {
      const fl = formatFloorNumeral(currentPath.floor, currentPath.zone)
      const floorText = fl.numeral === 'Out' ? 'Outdoors' : `Floor ${fl.numeral}`
      const detail = nearestPlace?.name || `toward ${currentPath.label_end}`
      setAnnouncement(`${floorText}, ${detail}`)
    }, 1000)
    return () => window.clearTimeout(t)
  }, [nodeSnap?.nodeId, nodeSnap?.mode, cruise, currentPath, nearestPlace?.name])

  const dismissHint = useCallback(() => {
    if (showHint) {
      setShowHint(false)
      writeSessionFlag('ct_hint_seen')
    }
  }, [showHint])

  const handleMove = useCallback(
    (m: ComputedMove) => {
      dismissHint()
      setCruise(false)
      if (m.k === 'forward') {
        globalEngine.step(1)
      } else if (m.k === 'back' && m.rw) {
        globalEngine.step(-1)
      } else {
        void globalEngine.take(m)
      }
    },
    [dismissHint],
  )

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
      setHelpOpen(false)
      setSelectedPlace(null)
      setRouteSheetOpen(false)
    },
  })

  // `?` and `f` shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === '?') {
        e.preventDefault()
        setHelpOpen((v) => !v)
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault()
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {})
        } else {
          void document.documentElement.requestFullscreen().catch(() => {})
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const handleGoToLevel = useCallback(async (lvl: LevelOut) => {
    try {
      const ov = await fetchLevelOverview(lvl.id)
      const firstPath = ov.paths[0]
      if (firstPath) {
        void globalEngine.goTo(`${firstPath.id}:0000`, 1)
      }
    } catch {
      // ignore
    }
  }, [])

  const hasForward = moves.some((m) => m.k === 'forward')
  const hasBack = moves.some((m) => m.k === 'back')
  const turnMove = moves.find((m) => m.k === 'turn') ?? null
  const isAtEnd = Boolean(
    nodeSnap && currentPath && (nodeSnap.idx === 0 || nodeSnap.idx === currentPath.node_count - 1),
  )

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-[#1D2A36] text-[#F6F7F4]">
        <p className="ct-body text-[16px] text-[#F6F7F4]">{error}</p>
        <Link
          to="/"
          className="ct-display inline-flex items-center min-h-[48px] px-5 rounded-[12px] bg-[#0FA38F] text-[#1D2A36] font-semibold ct-sign-edge"
        >
          Back to campus map
        </Link>
      </div>
    )
  }

  return (
    <div
      className="relative w-screen h-screen bg-[#1D2A36] text-[#F6F7F4] overflow-hidden select-none"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onPointerDown={() => setTopBarDimmed(false)}
    >
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <EngineCanvas nodeId={nodeSnap?.nodeId ?? null} buffering={buffering} />
      <PerfHUD />

      {nodeSnap && currentPath && (
        <>
          {/* Top bar */}
          <header
            className={`absolute top-0 inset-x-0 z-30 px-3 pt-[max(12px,env(safe-area-inset-top))] pb-2 bg-[#1D2A36] border-b border-[rgba(246,247,244,0.16)] flex items-center gap-2 transition-opacity duration-200 ${
              topBarDimmed ? 'opacity-40' : 'opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="Back to campus map"
              className="ct-focus-ring min-h-[48px] min-w-[48px] rounded-[12px] border border-[rgba(246,247,244,0.16)] bg-[#1D2A36] text-[#F6F7F4] flex items-center justify-center hover:bg-[#253646] cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              data-testid="viewer-search-btn"
              className="ct-focus-ring flex-1 min-h-[48px] rounded-[12px] border border-[rgba(246,247,244,0.16)] bg-[#16202A] px-3.5 flex items-center gap-2.5 text-left text-[15px] text-[#A9B6C2] hover:text-[#F6F7F4] cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Search places</span>
            </button>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Controls and gestures help"
              data-testid="viewer-help-btn"
              className="ct-focus-ring min-h-[48px] min-w-[48px] rounded-[12px] border border-[rgba(246,247,244,0.16)] bg-[#1D2A36] text-[#F6F7F4] flex items-center justify-center hover:bg-[#253646] cursor-pointer"
            >
              <HelpCircle className="w-5 h-5" aria-hidden="true" />
            </button>
          </header>

          {/* Floor plate top-left */}
          <div className="pointer-events-none absolute top-[76px] left-[14px] z-30 flex flex-col gap-2">
            <FloorPlate
              zone={currentPath.zone}
              floor={currentPath.floor}
              levelName={currentLevel?.name}
              labelStart={currentPath.label_start}
              labelEnd={currentPath.label_end}
              nearestPlaceName={nearestPlace?.name}
              nearestPlaceDistM={nearestPlace?.distM}
              nearestPlaceMaxM={viewerConfig.nearest_place_m}
            />

            {routeStatus.route && (
              <div className="pointer-events-auto max-w-[340px]">
                <RouteBanner
                  instructionText={
                    routeStatus.arrived
                      ? `You have arrived at ${routeDest?.name ?? 'destination'}`
                      : routeStatus.route.instructions[routeStatus.legIndex]?.text ?? 'Following route'
                  }
                  remainingMeters={routeStatus.route.distance_m}
                  playing={routeStatus.playing}
                  arrived={routeStatus.arrived}
                  onPauseResume={() => {
                    if (routeStatus.playing) globalEngine.pause()
                    else globalEngine.resume()
                  }}
                  onStop={() => globalEngine.clearRoute()}
                />
              </div>
            )}
          </div>

          {/* Portrait rotate hint */}
          {showRotateHint && (
            <div className="pointer-events-none absolute top-[156px] inset-x-0 z-30 flex justify-center px-4">
              <div className="rounded-full bg-[#1D2A36] border border-[rgba(246,247,244,0.2)] px-3.5 py-1.5 text-[13px] text-[#F6F7F4] ct-sign-edge">
                Rotate for a wider view
              </div>
            </div>
          )}

          {/* Scene floor decals + door signs */}
          <FloorDecals moves={moves} onTakeMove={handleMove} />
          <DoorSigns moves={moves} onTakeMove={handleMove} />

          {/* Bottom-left Minimap */}
          <div className="absolute bottom-4 left-3.5 z-30">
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

          {/* Bottom-right WalkPad + LevelsChip + FirstRunHint */}
          <div className="absolute bottom-4 right-3.5 z-30 flex flex-col items-end gap-2.5">
            <FirstRunHint visible={showHint} onDismiss={dismissHint} />
            <LevelsChip
              moves={moves}
              currentPath={currentPath}
              currentLevel={currentLevel}
              allLevels={levels}
              isAtEnd={isAtEnd}
              onTakeMove={handleMove}
              onGoToLevel={handleGoToLevel}
            />
            <WalkPad
              hasForward={hasForward}
              hasBack={hasBack}
              turnMove={turnMove}
              buffering={buffering}
              cruise={cruise}
              onFirstInput={dismissHint}
              onStepForward={() => {
                setCruise(false)
                globalEngine.step(1)
              }}
              onStepBack={() => {
                setCruise(false)
                const back = moves.find((m) => m.k === 'back')
                if (back) handleMove(back)
              }}
              onStartWalk={(dir) => globalEngine.startWalk(dir)}
              onStopWalk={() => globalEngine.stopWalk()}
              onCruiseStart={() => {
                setCruise(true)
                globalEngine.startWalk(1)
              }}
              onCruiseStop={() => {
                setCruise(false)
                globalEngine.stopWalk()
              }}
              onTurnAround={(m) => handleMove(m)}
            />
          </div>
        </>
      )}

      {/* Search Sheet */}
      <Sheet
        open={searchOpen}
        title="Search places"
        onClose={() => setSearchOpen(false)}
        testId="search-sheet"
      >
        <SearchBar
          levels={levels}
          autoFocus
          onClose={() => setSearchOpen(false)}
          onSelectPlace={(pl) => {
            setSearchOpen(false)
            setSelectedPlace(pl)
          }}
        />
      </Sheet>

      <PlaceSheet
        place={selectedPlace}
        levels={levels}
        onClose={() => setSelectedPlace(null)}
        onWalkHere={(nid) => {
          setSelectedPlace(null)
          void globalEngine.goTo(nid, 1)
        }}
        onDirections={(pl) => {
          setSelectedPlace(null)
          setRouteDest(pl)
          setRouteSheetOpen(true)
        }}
      />

      <RouteSheet
        open={routeSheetOpen}
        fromLabel="Where I am now"
        destination={routeDest}
        route={previewRoute}
        loading={routeLoading}
        error={routeError}
        accessible={accessible}
        speedMultiplier={speedMultiplier}
        onToggleAccessible={setAccessible}
        onChangeSpeed={setSpeedMultiplier}
        onStartWalkthrough={() => {
          if (!previewRoute) return
          setRouteSheetOpen(false)
          void globalEngine.playRoute(previewRoute, speedMultiplier)
        }}
        onWalkHere={(nid) => {
          setRouteSheetOpen(false)
          void globalEngine.goTo(nid, 1)
        }}
        onJumpToStep={(nid) => {
          setRouteSheetOpen(false)
          void globalEngine.goTo(nid, 1)
        }}
        onClose={() => setRouteSheetOpen(false)}
      />

      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
