import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ExteriorVideoConfig } from '../api/client'
import { buildingBandColors } from '../ui/buildingColors'
import { Plate } from '../ui/Plate'

interface ExteriorPlayerProps {
  config: ExteriorVideoConfig
  seekToSec?: number | null
  onSelectBuilding: (buildingId: string) => void
}

export function ExteriorPlayer({
  config,
  seekToSec,
  onSelectBuilding,
}: ExteriorPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (isDesktop && !reducedMotion) {
      v.loop = true
      v.play().then(() => setPlaying(true)).catch(() => {})
    }
  }, [config.url])

  useEffect(() => {
    if (seekToSec == null) return
    const v = videoRef.current
    if (!v) return
    v.currentTime = seekToSec
    v.pause()
    setPlaying(false)
    setCurrentTime(seekToSec)
  }, [seekToSec])

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      v.play().then(() => setPlaying(true)).catch(() => {})
    } else {
      v.pause()
      setPlaying(false)
    }
  }

  const handleChapterClick = (buildingId: string, tSec: number) => {
    const v = videoRef.current
    if (v) {
      v.currentTime = tSec
      v.pause()
      setPlaying(false)
      setCurrentTime(tSec)
    }
    onSelectBuilding(buildingId)
  }

  return (
    <div
      className="relative w-full h-full bg-[#1D2A36] flex items-center justify-center overflow-hidden"
      data-testid="exterior-player"
    >
      <video
        ref={videoRef}
        src={config.url}
        poster={config.poster}
        muted
        playsInline
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="w-full h-full object-contain bg-[#111921]"
      />

      {/* Custom control bar + chapter plates */}
      <div className="absolute inset-x-3 bottom-4 z-20 flex flex-col items-center gap-2.5">
        {(config.chapters ?? []).length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(config.chapters ?? []).map((ch) => {
              const band = buildingBandColors(ch.building_id)[0]
              return (
                <button
                  key={`${ch.building_id}-${ch.t_sec}`}
                  type="button"
                  onClick={() => handleChapterClick(ch.building_id, ch.t_sec)}
                  className="ct-focus-ring ct-display inline-flex items-center overflow-hidden rounded-[6px] bg-[#F6F7F4] text-[#1D2A36] border border-[rgba(29,42,54,0.22)] ct-sign-edge min-h-[44px] pr-3 text-[14px] font-semibold cursor-pointer hover:bg-white"
                >
                  <span
                    className="w-[5px] self-stretch mr-2.5"
                    style={{ backgroundColor: band }}
                    aria-hidden="true"
                  />
                  <span>{ch.label}</span>
                </button>
              )
            })}
          </div>
        )}

        <Plate variant="dark" className="w-full max-w-xl px-3 py-2 flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause 3D video' : 'Play 3D video'}
            className="ct-focus-ring min-h-[44px] min-w-[44px] rounded-[10px] bg-[#0FA38F] text-[#1D2A36] flex items-center justify-center cursor-pointer"
          >
            {playing ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(duration, 1)}
            step={0.1}
            value={currentTime}
            aria-label="Seek 3D exterior video"
            onChange={(e) => {
              const t = Number(e.target.value)
              setCurrentTime(t)
              if (videoRef.current) videoRef.current.currentTime = t
            }}
            className="flex-1 accent-[#0FA38F]"
          />
          <span className="ct-tabular text-[13px] text-[#A9B6C2] shrink-0">
            {Math.floor(currentTime)}s
          </span>
        </Plate>
      </div>
    </div>
  )
}
