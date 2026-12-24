import { Link } from 'react-router-dom'
import type { LevelOut, PathOut } from '../api/client'

interface StreetViewHUDProps {
  path: PathOut
  level: LevelOut | undefined
  heading: number
  lastDir: 1 | -1
  nearestPlaceName: string | null
  onToggleSearch: () => void
  onToggleMap: () => void
}

export function StreetViewHUD({
  path,
  level,
  heading,
  lastDir,
  nearestPlaceName,
  onToggleSearch,
  onToggleMap,
}: StreetViewHUDProps) {
  const toward = lastDir === 1 ? path.label_end : path.label_start
  const floorLabel = level?.kind === 'outdoor' ? 'Outdoors' : path.floor.toUpperCase()

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-3">
      {/* Top-left location chip + nearest place */}
      <div className="pointer-events-auto flex flex-col gap-1 max-w-[65vw] sm:max-w-md">
        <div className="flex items-center gap-2 rounded-xl bg-neutral-900/80 border border-white/15 px-3 py-2 text-xs sm:text-sm text-neutral-100 shadow-lg backdrop-blur-sm">
          <Link
            to="/"
            aria-label="Campus home"
            className="text-sky-400 hover:text-sky-300 font-semibold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
          >
            ⌂
          </Link>
          <span className="truncate">
            <span className="font-semibold">{path.zone}</span>
            <span className="text-neutral-400"> · {floorLabel} · </span>
            <span className="text-neutral-200">toward {toward}</span>
          </span>
        </div>

        {nearestPlaceName && (
          <div className="self-start rounded-lg bg-neutral-900/70 border border-white/10 px-2.5 py-1 text-xs text-sky-200 backdrop-blur-sm">
            Near {nearestPlaceName}
          </div>
        )}
      </div>

      {/* Top-right controls: search, map toggle, level chip, compass */}
      <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleSearch}
          aria-label="Search places"
          className="px-2.5 py-2 rounded-xl bg-neutral-900/80 hover:bg-neutral-800 border border-white/15 text-xs sm:text-sm text-neutral-100 shadow-lg backdrop-blur-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          Search
        </button>

        <button
          type="button"
          onClick={onToggleMap}
          aria-label="Toggle map"
          className="px-2.5 py-2 rounded-xl bg-neutral-900/80 hover:bg-neutral-800 border border-white/15 text-xs sm:text-sm text-neutral-100 shadow-lg backdrop-blur-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          Map
        </button>

        {level && (
          <span className="hidden sm:inline-block px-2.5 py-2 rounded-xl bg-neutral-900/75 border border-white/10 text-xs text-neutral-300 backdrop-blur-sm">
            {level.name}
          </span>
        )}

        <div
          className="w-9 h-9 rounded-full bg-neutral-900/80 border border-white/15 flex items-center justify-center shadow-lg backdrop-blur-sm"
          aria-label={`Compass heading ${Math.round(heading)} degrees`}
          title={`Heading ${Math.round(heading)}°`}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 transition-transform duration-150"
            style={{ transform: `rotate(${-heading}deg)` }}
            aria-hidden="true"
          >
            <polygon points="12,3 15,12 12,10 9,12" fill="#38bdf8" />
            <polygon points="12,21 15,12 12,14 9,12" fill="#737373" />
          </svg>
        </div>
      </div>
    </div>
  )
}
