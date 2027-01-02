import { Accessibility, ArrowLeft, ArrowRight, ChevronDown, ChevronUp, DoorOpen, HelpCircle, RotateCw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  fetchLevelOverview,
  fetchPath,
  fetchPlace,
  fetchRoute,
  type PathOut,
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
import { useA11yStore } from '../store/useA11yStore'
import { useViewerStore } from '../store/useViewerStore'
import { AccessibilitySheet } from '../ui/AccessibilitySheet'
import { FloorPlate } from '../ui/FloorPlate'
import { formatFloorNumeral } from '../ui/buildingColors'
import { Sheet } from '../ui/Sheet'
import { DoorSigns } from './DoorSigns'
import { FirstRunHint } from './FirstRunHint'
import { FloorDecals } from './FloorDecals'
import { HelpOverlay } from './HelpOverlay'
import { buildDescribeViewSentence, speakText } from './describeView'
import { LiftCallPlate } from './lift/LiftCallPlate'
import { LiftTransition, type ActiveLiftTransition } from './lift/LiftTransition'
import { StairsTransition, type ActiveStairsTransition } from './lift/StairsTransition'
import {
  buildingReachableFloors,
  buildingVerticalOptions,
  findLiftZoneMoves,
  floorLabelShort,
  liftOptions,
  reachableLiftFloors,
  type ReachableFloor,
  type VerticalDirectionOption,
} from './lift/liftLogic'
import { unlockLiftAudio } from './lift/liftSound'
import { findRoomExitTarget, isRoomPath } from './roomExit'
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
  const a11y = useA11yStore()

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
  const [roomsOpen, setRoomsOpen] = useState(false)
  const [selectedPlace, setSelectedPlace] = useState<PlaceOut | null>(null)
  const [routeDest, setRouteDest] = useState<PlaceOut | null>(null)
  const [routeSheetOpen, setRouteSheetOpen] = useState(false)
  const [previewRoute, setPreviewRoute] = useState<RouteResponse | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState<string | null>(null)
  const [accessible, setAccessible] = useState(false)
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2 | 3>(1)
  const [cruise, setCruise] = useState(false)
  const [tapWalking, setTapWalking] = useState(false)
  const [topBarDimmed, setTopBarDimmed] = useState(false)
  const [showHint, setShowHint] = useState(() => !readSessionFlag('ct_hint_seen'))
  const [showRotateHint, setShowRotateHint] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [activeLift, setActiveLift] = useState<ActiveLiftTransition | null>(null)
  const [activeStairs, setActiveStairs] = useState<ActiveStairsTransition | null>(null)
  const [takingLiftLabel, setTakingLiftLabel] = useState<string | null>(null)
  const [liftPathCache, setLiftPathCache] = useState<Map<string, PathOut>>(() => new Map())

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
      const msg = `${floorText}, ${detail}`
      setAnnouncement(msg)
      if (a11y.speakChanges) {
        speakText(msg)
      }
    }, 1000)
    return () => window.clearTimeout(t)
  }, [nodeSnap?.nodeId, nodeSnap?.mode, cruise, currentPath, nearestPlace?.name, a11y.speakChanges])

  const dismissHint = useCallback(() => {
    if (showHint) {
      setShowHint(false)
      writeSessionFlag('ct_hint_seen')
    }
  }, [showHint])

  const liftZoneMoves = useMemo(() => {
    if (!currentPath || !nodeSnap) return []
    return findLiftZoneMoves(currentPath, nodeSnap.idx, viewerConfig.lift_zone_m, liftPathCache)
  }, [currentPath, nodeSnap, viewerConfig.lift_zone_m, liftPathCache])

  useEffect(() => {
    if (!currentPath || !nodeSnap) return
    let cancelled = false
    const seed = new Map(liftPathCache)
    if (!seed.has(currentPath.id)) {
      seed.set(currentPath.id, currentPath)
    }
    const curS = Number(currentPath.nodes[nodeSnap.idx]?.[3] ?? 0)
    const queue: string[] = []
    for (const [kIdxStr, arr] of Object.entries(currentPath.moves ?? {})) {
      const kIdx = Number.parseInt(kIdxStr, 10)
      const kS = Number(currentPath.nodes[kIdx]?.[3] ?? Infinity)
      if (Math.abs(kS - curS) > viewerConfig.lift_zone_m) continue
      for (const mv of arr) {
        if (mv.k === 'junction' || mv.k === 'lift') {
          const pid = mv.to.split(':')[0]
          if (pid && !seed.has(pid)) queue.push(pid)
        }
      }
    }
    for (const m of liftZoneMoves) {
      if (m.k !== 'lift') continue
      const pid = m.to.split(':')[0]
      if (pid && !seed.has(pid)) queue.push(pid)
    }
    if (queue.length === 0) {
      if (seed.size !== liftPathCache.size) setLiftPathCache(seed)
      return
    }
    void (async () => {
      const visited = new Set<string>(seed.keys())
      while (queue.length > 0 && !cancelled) {
        const pid = queue.shift()!
        if (visited.has(pid)) continue
        visited.add(pid)
        try {
          const p = await fetchPath(pid)
          if (cancelled) return
          seed.set(pid, p)
          for (const arr of Object.values(p.moves ?? {})) {
            for (const mv of arr) {
              if (mv.k === 'lift' || (mv.k === 'junction' && p.level_id === currentPath.level_id)) {
                const nextPid = mv.to.split(':')[0]
                if (nextPid && !visited.has(nextPid)) queue.push(nextPid)
              }
            }
          }
        } catch {
          // ignore
        }
      }
      if (!cancelled) setLiftPathCache(new Map(seed))
    })()
    return () => {
      cancelled = true
    }
  }, [currentPath, nodeSnap?.idx, viewerConfig.lift_zone_m, liftZoneMoves]) // eslint-disable-line react-hooks/exhaustive-deps

  const liftOpts = useMemo(() => {
    const local = liftOptions(liftZoneMoves, currentLevel, levels)
    if (local.mode) return local
    return buildingVerticalOptions(currentLevel, levels)
  }, [liftZoneMoves, currentLevel, levels])

  const reachableFloors = useMemo(() => {
    if (!currentPath) return []
    const local = reachableLiftFloors(
      currentPath.id,
      currentPath.level_id,
      liftPathCache,
      levels,
      liftZoneMoves,
    )
    if (local.length > 0) return local
    return buildingReachableFloors(currentLevel, levels)
  }, [currentLevel, currentPath, liftPathCache, levels, liftZoneMoves])

  const runLiftTransition = useCallback(
    (targetNodeId: string, fromLevelId: string, toLevelId: string, floorsCrossed: number, fromRoute = false) =>
      globalEngine.takeVertical(
        targetNodeId,
        () =>
          new Promise<void>((resolve) => {
            const fromLvl = levels.find((l) => l.id === fromLevelId)
            const toLvl = levels.find((l) => l.id === toLevelId)
            const fromNum = fromLvl
              ? formatFloorNumeral(fromLvl.floor, fromLvl.zone).numeral
              : 'G'
            const toNum = toLvl ? formatFloorNumeral(toLvl.floor, toLvl.zone).numeral : '1'
            const destLabel = floorLabelShort(toLvl)
            setTakingLiftLabel(`Taking the lift to ${destLabel.toLowerCase()}`)
            setActiveLift({
              fromNumeral: fromNum,
              toNumeral: toNum,
              fromOrder: fromLvl?.order ?? 0,
              toOrder: toLvl?.order ?? 0,
              floorsCrossed: Math.max(1, floorsCrossed),
              destLabel,
              isDestReady: () => globalEngine.isNodeDecoded(targetNodeId),
              onSwap: () => globalEngine.goTo(targetNodeId, 1, false),
              onDone: () => {
                setActiveLift(null)
                setTakingLiftLabel(null)
                resolve()
              },
            })
          }),
        fromRoute,
      ),
    [levels],
  )

  const runStairsTransition = useCallback(
    (targetNodeId: string, toLevelId: string, direction: 'up' | 'down') =>
      globalEngine.takeVertical(targetNodeId, () =>
        new Promise<void>((resolve) => {
          const toLvl = levels.find((l) => l.id === toLevelId)
          setActiveStairs({
            direction,
            destLabel: floorLabelShort(toLvl),
            onSwap: () => globalEngine.goTo(targetNodeId, 1, false),
            onDone: () => {
              setActiveStairs(null)
              resolve()
            },
          })
        }),
      ),
    [levels],
  )

  useEffect(() => {
    globalEngine.setVerticalTransitionHandler((targetNodeId, toLevelId, floorsCrossed) => {
      const fromLvlId = globalEngine.getNodeSnapshot()?.path.level_id ?? toLevelId
      return runLiftTransition(targetNodeId, fromLvlId, toLevelId, floorsCrossed, true)
    })
    return () => globalEngine.setVerticalTransitionHandler(null)
  }, [runLiftTransition])

  const handleCallOption = useCallback(
    (opt: VerticalDirectionOption) => {
      dismissHint()
      setCruise(false)
      unlockLiftAudio()
      if (!currentPath) return
      if (opt.move.k === 'stairs') {
        void runStairsTransition(
          opt.move.to,
          opt.destLevel.id,
          opt.destLevel.order >= (currentLevel?.order ?? 0) ? 'up' : 'down',
        )
      } else {
        void runLiftTransition(
          opt.move.to,
          currentPath.level_id,
          opt.destLevel.id,
          opt.floorsCrossed,
        )
      }
    },
    [currentLevel?.order, currentPath, dismissHint, runLiftTransition, runStairsTransition],
  )

  const handlePickReachable = useCallback(
    (floor: ReachableFloor) => {
      dismissHint()
      setCruise(false)
      unlockLiftAudio()
      if (!currentPath) return
      void runLiftTransition(floor.targetNodeId, currentPath.level_id, floor.level.id, floor.floorsCrossed)
    },
    [currentPath, dismissHint, runLiftTransition],
  )

  const handleMove = useCallback(
    (m: ComputedMove) => {
      dismissHint()
      setCruise(false)
      if (m.k === 'forward') {
        globalEngine.step(1)
      } else if (m.k === 'back' && m.rw) {
        globalEngine.step(-1)
      } else if ((m.k === 'lift' || m.k === 'stairs') && currentPath) {
        unlockLiftAudio()
        const toPid = m.to.split(':')[0]
        const toLvlId = toPid.split('_').slice(0, 2).join('_')
        const fromOrder = currentLevel?.order ?? 0
        const toOrder = levels.find((l) => l.id === toLvlId)?.order ?? fromOrder
        const floorsCrossed = Math.max(1, Math.abs(toOrder - fromOrder))
        if (m.k === 'stairs') {
          void runStairsTransition(m.to, toLvlId, toOrder >= fromOrder ? 'up' : 'down')
        } else {
          void runLiftTransition(m.to, currentPath.level_id, toLvlId, floorsCrossed)
        }
      } else {
        void globalEngine.take(m)
      }
    },
    [currentLevel?.order, currentPath, dismissHint, levels, runLiftTransition, runStairsTransition],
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

  const handleDescribeView = useCallback(() => {
    if (!currentPath) return
    const sentence = buildDescribeViewSentence({
      zone: currentPath.zone,
      floor: currentPath.floor,
      levelName: currentLevel?.name,
      labelEnd: currentPath.label_end,
      nearestPlaceName: nearestPlace?.name,
      nearestPlaceDistM: nearestPlace?.distM,
      nearestPlaceMaxM: viewerConfig.nearest_place_m,
      moves,
    })
    setAnnouncement(sentence)
    speakText(sentence)
  }, [
    currentLevel?.name,
    currentPath,
    moves,
    nearestPlace?.distM,
    nearestPlace?.name,
    viewerConfig.nearest_place_m,
  ])

  // `?`, `f`, `d`, `PageUp`, `PageDown` shortcuts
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
      } else if (e.key.toLowerCase() === 'd' && (e.shiftKey || !moves.some((m) => m.bucket === 'right'))) {
        e.preventDefault()
        handleDescribeView()
      } else if (e.key === 'PageUp' && liftOpts.up) {
        e.preventDefault()
        handleCallOption(liftOpts.up)
      } else if (e.key === 'PageDown' && liftOpts.down) {
        e.preventDefault()
        handleCallOption(liftOpts.down)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleCallOption, handleDescribeView, liftOpts.down, liftOpts.up, moves])

  const hasForward = moves.some((m) => m.k === 'forward')
  const hasBack = moves.some((m) => m.k === 'back')
  const turnMove = moves.find((m) => m.k === 'turn') ?? null
  const inRoom = Boolean(currentPath && isRoomPath(currentPath.id))

  const handleExitRoom = useCallback(async () => {
    if (!currentPath) return
    dismissHint()
    setCruise(false)
    const directTarget = findRoomExitTarget(currentPath)
    if (directTarget) {
      void globalEngine.goTo(directTarget, 1, true)
      return
    }
    try {
      const ov = await fetchLevelOverview(currentPath.level_id)
      const corridor = ov.paths.find((p) => !isRoomPath(p.id))
      if (corridor) {
        void globalEngine.goTo(`${corridor.id}:0000`, 1, true)
      }
    } catch {
      // ignore
    }
  }, [currentPath, dismissHint])

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-[#26323C] text-[#EEF1F3]">
        <p className="ct-body text-[16px] text-[#EEF1F3]">{error}</p>
        <Link
          to="/map"
          className="ct-display ct-focus-ring ct-target inline-flex items-center px-5 rounded-[14px] bg-[#8DB7AE] text-[#26323C] font-semibold"
        >
          Back to campus map
        </Link>
      </div>
    )
  }

  const leftBranch = moves.find((m) => m.bucket === 'left') ?? null
  const rightBranch = moves.find((m) => m.bucket === 'right') ?? null

  return (
    <div
      className="relative w-screen h-screen bg-[#26323C] text-[#EEF1F3] overflow-hidden select-none"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onPointerDown={() => setTopBarDimmed(false)}
    >
      <a
        href="#viewer-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[950] focus:px-4 focus:py-2 focus:rounded-[14px] focus:bg-[#26323C] focus:text-[#EEF1F3] ct-focus-ring"
      >
        Skip to content
      </a>

      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <main id="viewer-main" className="relative w-full h-full">
        <h1 className="sr-only">Street view walkthrough</h1>
        <EngineCanvas nodeId={nodeSnap?.nodeId ?? null} buffering={buffering} />
      </main>
      <PerfHUD />

      {nodeSnap && currentPath && (
        <>
          {/* Top bar */}
          <header
            className={`absolute top-0 inset-x-0 z-30 px-3 pt-[max(12px,env(safe-area-inset-top))] pb-2 bg-[#26323C]/90 border-b border-[var(--ct-hairline)] flex items-center gap-2 transition-opacity duration-300 ${
              topBarDimmed ? 'opacity-40' : 'opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => navigate('/map')}
              aria-label="Back to campus map"
              className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive rounded-[14px] text-[#EEF1F3] flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              data-testid="viewer-search-btn"
              className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive flex-1 rounded-[14px] px-3.5 flex items-center gap-2.5 text-left text-[15px] text-[#C9D1D8] hover:text-[#EEF1F3] cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Search places</span>
            </button>

            <button
              type="button"
              onClick={() => a11y.setSheetOpen(true)}
              aria-label="Accessibility settings"
              data-testid="a11y-open-btn"
              className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive rounded-[14px] text-[#EEF1F3] flex items-center justify-center cursor-pointer"
            >
              <Accessibility className="w-5 h-5 text-[#8DB7AE]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Controls and gestures help"
              data-testid="viewer-help-btn"
              className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive rounded-[14px] text-[#EEF1F3] flex items-center justify-center cursor-pointer"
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
                    takingLiftLabel
                      ? takingLiftLabel
                      : routeStatus.arrived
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
              <div className="ct-ceramic rounded-full px-3.5 py-1.5 text-[13px] text-[#EEF1F3]">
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

          {/* On-screen accessible walk buttons (when enabled) */}
          {a11y.walkButtons && (
            <div
              data-testid="a11y-walk-bar"
              className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 ct-ceramic rounded-[18px] p-1.5"
            >
              <button
                type="button"
                disabled={!leftBranch}
                onClick={() => leftBranch && handleMove(leftBranch)}
                aria-label="Turn left"
                className="ct-focus-ring ct-target px-3 rounded-[14px] text-[#EEF1F3] hover:bg-white/10 disabled:opacity-35 flex items-center gap-1 text-[13px] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Left</span>
              </button>
              <button
                type="button"
                disabled={!hasForward}
                onClick={() => globalEngine.step(1)}
                aria-label="Step forward"
                className="ct-focus-ring ct-target px-3 rounded-[14px] bg-[#8DB7AE] text-[#26323C] font-medium disabled:opacity-35 flex items-center gap-1 text-[13px] cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Forward</span>
              </button>
              <button
                type="button"
                disabled={!hasBack}
                onClick={() => {
                  const back = moves.find((m) => m.k === 'back')
                  if (back) handleMove(back)
                }}
                aria-label="Step back"
                className="ct-focus-ring ct-target px-3 rounded-[14px] text-[#EEF1F3] hover:bg-white/10 disabled:opacity-35 flex items-center gap-1 text-[13px] cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Back</span>
              </button>
              {turnMove && (
                <button
                  type="button"
                  onClick={() => handleMove(turnMove)}
                  aria-label="Turn around"
                  className="ct-focus-ring ct-target px-3 rounded-[14px] text-[#EEF1F3] hover:bg-white/10 flex items-center gap-1 text-[13px] cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Turn</span>
                </button>
              )}
              <button
                type="button"
                disabled={!rightBranch}
                onClick={() => rightBranch && handleMove(rightBranch)}
                aria-label="Turn right"
                className="ct-focus-ring ct-target px-3 rounded-[14px] text-[#EEF1F3] hover:bg-white/10 disabled:opacity-35 flex items-center gap-1 text-[13px] cursor-pointer"
              >
                <span className="hidden sm:inline">Right</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Bottom-right WalkPad + LiftCallPlate + Exit room + Rooms + FirstRunHint */}
          <div className="absolute bottom-4 right-3.5 z-30 flex flex-col items-end gap-2.5">
            <FirstRunHint visible={showHint} onDismiss={dismissHint} />
            <div className="flex items-center gap-2">
              {currentPath && (placesByLevel[currentPath.level_id]?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setRoomsOpen(true)}
                  data-testid="floor-rooms-btn"
                  aria-label="Rooms on this floor"
                  className="ct-display ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-4 rounded-[14px] text-[#EEF1F3] text-[14px] font-medium flex items-center gap-2 cursor-pointer"
                >
                  <DoorOpen className="w-4 h-4 text-[#8DB7AE]" aria-hidden="true" />
                  <span>Rooms ({placesByLevel[currentPath.level_id].length})</span>
                </button>
              )}
              {inRoom && (
                <button
                  type="button"
                  onClick={() => void handleExitRoom()}
                  data-testid="exit-room-btn"
                  aria-label="Exit room to corridor"
                  className="ct-display ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-4 rounded-[14px] border-[#8DB7AE] text-[#EEF1F3] text-[14px] font-medium flex items-center gap-2 cursor-pointer"
                >
                  <DoorOpen className="w-4 h-4 text-[#8DB7AE]" aria-hidden="true" />
                  <span>Exit room</span>
                </button>
              )}
            </div>
            <LiftCallPlate
              options={liftOpts}
              reachableFloors={reachableFloors}
              busy={Boolean(activeLift || activeStairs)}
              onCall={handleCallOption}
              onPickReachable={handlePickReachable}
            />
            <WalkPad
              hasForward={hasForward}
              hasBack={hasBack}
              turnMove={turnMove}
              buffering={buffering}
              cruise={cruise}
              walkMode={a11y.walkMode}
              tapWalking={tapWalking}
              onTapWalkToggle={() => {
                if (tapWalking) {
                  setTapWalking(false)
                  globalEngine.stopWalk()
                } else {
                  setTapWalking(true)
                  globalEngine.startWalk(1)
                }
              }}
              onFirstInput={dismissHint}
              onStepForward={() => {
                setCruise(false)
                setTapWalking(false)
                globalEngine.step(1)
              }}
              onStepBack={() => {
                setCruise(false)
                setTapWalking(false)
                const back = moves.find((m) => m.k === 'back')
                if (back) handleMove(back)
              }}
              onStartWalk={(dir) => globalEngine.startWalk(dir)}
              onStopWalk={() => {
                setTapWalking(false)
                globalEngine.stopWalk()
              }}
              onCruiseStart={() => {
                setCruise(true)
                globalEngine.startWalk(1)
              }}
              onCruiseStop={() => {
                setCruise(false)
                setTapWalking(false)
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
      <Sheet
        open={roomsOpen}
        title="Rooms on this floor"
        onClose={() => setRoomsOpen(false)}
        testId="floor-rooms-sheet"
      >
        <div className="space-y-1.5">
          {[...(currentPath ? placesByLevel[currentPath.level_id] ?? [] : [])]
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
            .map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => {
                  setRoomsOpen(false)
                  void globalEngine.goTo(pl.node_id ?? `${pl.path_id}:0000`, 1, true)
                }}
                className="ct-focus-ring ct-target w-full text-left px-3.5 py-2.5 rounded-[14px] border border-[var(--ct-hairline)] bg-[#26323C]/65 hover:bg-white/10 flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="ct-body text-[15px] text-[#EEF1F3] truncate">{pl.name}</span>
                {pl.category && (
                  <span className="ct-body text-[12px] text-[#C9D1D8] shrink-0">
                    {pl.category}
                  </span>
                )}
              </button>
            ))}
        </div>
      </Sheet>
      <AccessibilitySheet
        open={a11y.sheetOpen}
        onClose={() => a11y.setSheetOpen(false)}
        onDescribeView={handleDescribeView}
        onOpenHelp={() => setHelpOpen(true)}
      />
      <LiftTransition transition={activeLift} />
      <StairsTransition transition={activeStairs} />
    </div>
  )
}
