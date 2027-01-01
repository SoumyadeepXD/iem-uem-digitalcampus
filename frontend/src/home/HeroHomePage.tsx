import { Accessibility, DoorOpen, Map as MapIcon, Pause, Play, Search, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  fetchBuildings,
  fetchExterior,
  type BuildingOut,
  type ExteriorVideoConfig,
  type PlaceOut,
} from '../api/client'
import { SearchBar } from '../search/SearchBar'
import { PlaceSheet } from '../search/PlaceSheet'
import { useA11yStore } from '../store/useA11yStore'
import { useViewerStore } from '../store/useViewerStore'
import { AccessibilitySheet } from '../ui/AccessibilitySheet'
import { Sheet } from '../ui/Sheet'
import { EquirectVideoPlayer, isEquirectangular } from './EquirectVideoPlayer'
import { resolveBuildingEntryNode } from './entryNodes'

function isConstrainedConnection(): boolean {
  if (typeof navigator === 'undefined') return false
  const conn = (navigator as unknown as {
    connection?: { saveData?: boolean; effectiveType?: string }
  }).connection
  if (!conn) return false
  return Boolean(
    conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g',
  )
}

const CHAPTER_TINTS: Record<string, string> = {
  b1: '#7E9FC4',
  b2: '#C4917C',
  b3: '#A3B18F',
}

export function HeroHomePage() {
  const navigate = useNavigate()
  const { levels, startNode, brandName, loadInit } = useViewerStore()
  const a11y = useA11yStore()

  const [exterior, setExterior] = useState<ExteriorVideoConfig | null>(null)
  const [exteriorLoaded, setExteriorLoaded] = useState(false)
  const [buildings, setBuildings] = useState<BuildingOut[]>([])
  const [videoReady, setVideoReady] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [equirect, setEquirect] = useState(false)
  const [parallax, setParallax] = useState({ x: 0, y: 0 })
  const [entering, setEntering] = useState(false)

  const [searchOpen, setSearchOpen] = useState(false)
  const [selectedPlace, setSelectedPlace] = useState<PlaceOut | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)

  const constrained = useMemo(() => isConstrainedConnection(), [])
  const allowAutoplay = !a11y.reduceMotion && !constrained

  useEffect(() => {
    void loadInit()
    let cancelled = false
    Promise.all([fetchExterior(), fetchBuildings()])
      .then(([ext, blds]) => {
        if (cancelled) return
        setExterior(ext)
        setBuildings(blds)
        setExteriorLoaded(true)
      })
      .catch(() => {
        if (!cancelled) setExteriorLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [loadInit])

  // Prefetch viewer and map chunks on idle
  useEffect(() => {
    const prefetch = () => {
      void import('../pages/StreetViewPage')
      void import('../home/HomePage')
    }
    const w = window as unknown as { requestIdleCallback?: (cb: () => void) => number }
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetch)
      return () => {
        const cw = window as unknown as { cancelIdleCallback?: (id: number) => void }
        cw.cancelIdleCallback?.(id)
      }
    }
    const t = window.setTimeout(prefetch, 800)
    return () => window.clearTimeout(t)
  }, [])

  // Sync mute state
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = !a11y.videoSound
    }
  }, [a11y.videoSound])

  // Autoplay when allowed
  useEffect(() => {
    const v = videoRef.current
    if (!v || !exterior?.url) return
    if (allowAutoplay) {
      v.muted = !a11y.videoSound
      void v.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
    } else {
      v.pause()
      setPlaying(false)
    }
  }, [allowAutoplay, exterior?.url, a11y.videoSound])

  const enterNode = useCallback(
    (nodeId: string) => {
      if (a11y.reduceMotion) {
        navigate(`/v/${encodeURIComponent(nodeId)}`)
        return
      }
      setEntering(true)
      window.setTimeout(() => {
        navigate(`/v/${encodeURIComponent(nodeId)}`)
      }, 480)
    },
    [a11y.reduceMotion, navigate],
  )

  const handleTogglePlay = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      void v.play().then(() => setPlaying(true)).catch(() => undefined)
    } else {
      v.pause()
      setPlaying(false)
    }
  }, [])

  const handleSeekChapter = useCallback((tSec: number) => {
    const v = videoRef.current
    if (!v) return
    v.currentTime = tSec
    void v.play().then(() => setPlaying(true)).catch(() => undefined)
  }, [])

  const posterSrc = exterior?.poster || '/media/exterior/poster.jpg'
  const hasVideo = Boolean(exterior?.url && !videoFailed)
  const showFallbackGradient = exteriorLoaded && !hasVideo && posterFailed

  const chapterButtons = [
    { key: 'b1', label: 'B1', color: CHAPTER_TINTS.b1 },
    { key: 'b2', label: 'B2', color: CHAPTER_TINTS.b2 },
    { key: 'b3', label: 'B3', color: CHAPTER_TINTS.b3 },
  ].map((ch, idx) => {
    const matched =
      exterior?.chapters?.find((c) => c.label.toLowerCase().includes(ch.key)) ??
      exterior?.chapters?.[idx]
    return {
      ...ch,
      tSec: matched?.t_sec ?? idx * 8,
    }
  })

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden bg-[#26323C] text-[#EEF1F3] transition-all duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)] ${
        entering ? 'opacity-0 scale-[1.03]' : 'opacity-100 scale-100'
      }`}
      onPointerMove={(e) => {
        if (a11y.reduceMotion || window.innerWidth < 1024) return
        const nx = (e.clientX / window.innerWidth - 0.5) * 12
        const ny = (e.clientY / window.innerHeight - 0.5) * 12
        setParallax({
          x: Math.max(-6, Math.min(6, nx)),
          y: Math.max(-6, Math.min(6, ny)),
        })
      }}
    >
      <a
        href="#hero-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[950] focus:px-4 focus:py-2 focus:rounded-[14px] focus:bg-[#26323C] focus:text-[#EEF1F3] ct-focus-ring"
      >
        Skip to content
      </a>

      {/* Background media layer */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          transform: a11y.reduceMotion
            ? 'none'
            : `translate3d(${parallax.x}px, ${parallax.y}px, 0) scale(1.02)`,
          transition: 'transform 250ms cubic-bezier(0.2, 0.7, 0.2, 1)',
        }}
      >
        {showFallbackGradient ? (
          <div className="absolute inset-0 ct-hero-fallback-gradient" data-testid="hero-fallback-gradient" />
        ) : (
          <img
            src={posterSrc}
            alt=""
            fetchPriority="high"
            onError={() => setPosterFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {hasVideo && (
          <video
            ref={videoRef}
            src={exterior!.url}
            poster={posterSrc}
            muted={!a11y.videoSound}
            loop
            playsInline
            preload={constrained ? 'metadata' : 'auto'}
            autoPlay={allowAutoplay}
            data-testid="hero-video"
            onCanPlay={() => {
              setVideoReady(true)
              const v = videoRef.current
              if (v && isEquirectangular(v.videoWidth, v.videoHeight, exterior?.projection ?? undefined)) {
                setEquirect(true)
              }
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setVideoFailed(true)}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-[400ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] ${
              equirect ? 'opacity-0 pointer-events-none' : videoReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {hasVideo && equirect && (
          <EquirectVideoPlayer videoEl={videoRef.current} reduceMotion={a11y.reduceMotion} />
        )}

        {/* Soft bottom Harbor gradient for legibility */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(to bottom, rgba(38,50,60,0.12) 0%, rgba(38,50,60,0) 45%, rgba(38,50,60,0.72) 100%)',
          }}
        />
      </div>

      {/* Top bar */}
      <header className="relative z-20 flex items-center justify-between px-5 sm:px-8 pt-[max(16px,env(safe-area-inset-top))]">
        <span className="ct-display text-[18px] sm:text-[20px] font-normal tracking-tight text-[#EEF1F3]">
          {brandName}
        </span>

        <nav aria-label="Hero controls" className="flex items-center gap-2">
          {hasVideo && (
            <>
              <button
                type="button"
                onClick={handleTogglePlay}
                data-testid="hero-play-toggle"
                aria-label={playing ? 'Pause campus video' : 'Play campus video'}
                className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-3.5 rounded-[14px] text-[#EEF1F3] flex items-center justify-center gap-1.5 text-[14px] cursor-pointer"
              >
                {playing ? (
                  <Pause className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4" aria-hidden="true" />
                )}
                {!playing && <span>Play</span>}
              </button>
              <button
                type="button"
                onClick={() => a11y.update({ videoSound: !a11y.videoSound })}
                data-testid="hero-mute-toggle"
                aria-label={a11y.videoSound ? 'Mute video sound' : 'Unmute video sound'}
                className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-3.5 rounded-[14px] text-[#EEF1F3] flex items-center justify-center cursor-pointer"
              >
                {a11y.videoSound ? (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => a11y.setSheetOpen(true)}
            data-testid="a11y-open-btn"
            aria-label="Accessibility settings"
            className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-3.5 rounded-[14px] text-[#EEF1F3] flex items-center justify-center gap-2 text-[14px] cursor-pointer"
          >
            <Accessibility className="w-5 h-5 text-[#8DB7AE]" aria-hidden="true" />
            <span className="hidden sm:inline">Accessibility</span>
          </button>
        </nav>
      </header>

      {/* Main bottom content */}
      <main
        id="hero-main"
        className="relative z-20 h-[calc(100vh-80px)] flex flex-col justify-end px-5 sm:px-8 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-4">
            <h1
              className={`ct-display font-light leading-[1.04] tracking-tight text-[#EEF1F3] ${
                a11y.reduceMotion ? '' : 'ct-enter-up'
              }`}
              style={{ fontSize: 'clamp(40px, 6vw, 88px)' }}
            >
              Walk the campus.
            </h1>

            <p
              className={`ct-body text-[17px] sm:text-[19px] text-[#C9D1D8] max-w-[54ch] ${
                a11y.reduceMotion ? '' : 'ct-enter-up'
              }`}
              style={a11y.reduceMotion ? undefined : { animationDelay: '120ms' }}
            >
              Start outside. Step into any building.
            </p>

            <div
              className={`flex flex-wrap items-center gap-2.5 pt-1 ${
                a11y.reduceMotion ? '' : 'ct-enter-up'
              }`}
              style={a11y.reduceMotion ? undefined : { animationDelay: '240ms' }}
            >
              <button
                type="button"
                data-testid="enter-b1-btn"
                onClick={() =>
                  enterNode(resolveBuildingEntryNode('b1', buildings, levels, startNode))
                }
                className="ct-focus-ring ct-ceramic ct-ceramic-interactive h-[56px] min-h-[var(--ct-target-min)] px-6 rounded-full text-[#EEF1F3] font-medium text-[16px] flex items-center gap-2.5 cursor-pointer"
              >
                <DoorOpen className="w-5 h-5 text-[#8DB7AE]" aria-hidden="true" />
                <span>Enter B1</span>
              </button>

              <button
                type="button"
                data-testid="enter-b23-btn"
                onClick={() =>
                  enterNode(resolveBuildingEntryNode('b23', buildings, levels, startNode))
                }
                className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-4 rounded-[14px] text-[#EEF1F3] text-[15px] cursor-pointer"
              >
                Enter B2 and B3
              </button>

              <button
                type="button"
                data-testid="hero-map-btn"
                onClick={() => navigate('/map')}
                className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-4 rounded-[14px] text-[#EEF1F3] text-[15px] flex items-center gap-2 cursor-pointer"
              >
                <MapIcon className="w-4 h-4 text-[#C9D1D8]" aria-hidden="true" />
                <span>Map</span>
              </button>

              <button
                type="button"
                data-testid="hero-search-btn"
                onClick={() => setSearchOpen(true)}
                className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-4 rounded-[14px] text-[#EEF1F3] text-[15px] flex items-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4 text-[#C9D1D8]" aria-hidden="true" />
                <span>Search</span>
              </button>
            </div>
          </div>

          {/* Chapter dots B1, B2, B3 */}
          {hasVideo && (
            <div className="flex items-center gap-2 self-start lg:self-end">
              {chapterButtons.map((ch) => (
                <button
                  key={ch.key}
                  type="button"
                  onClick={() => handleSeekChapter(ch.tSec)}
                  aria-label={`Jump video to ${ch.label}`}
                  className="ct-focus-ring ct-target ct-ceramic ct-ceramic-interactive px-3.5 rounded-full text-[13px] text-[#EEF1F3] flex items-center gap-2 cursor-pointer"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: ch.color }}
                    aria-hidden="true"
                  />
                  <span>{ch.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      <Sheet
        open={searchOpen}
        title="Search places"
        onClose={() => setSearchOpen(false)}
        testId="hero-search-sheet"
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
          enterNode(nid)
        }}
        onDirections={(pl) => {
          setSelectedPlace(null)
          const entry = resolveBuildingEntryNode('b1', buildings, levels, startNode)
          navigate(`/v/${encodeURIComponent(entry)}?dest=${encodeURIComponent(pl.id)}`)
        }}
      />

      <AccessibilitySheet
        open={a11y.sheetOpen}
        onClose={() => a11y.setSheetOpen(false)}
      />
    </div>
  )
}
