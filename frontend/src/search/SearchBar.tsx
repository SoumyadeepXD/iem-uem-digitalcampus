import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { searchPlaces, type LevelOut, type PlaceOut } from '../api/client'
import { buildingBandColors, formatBuildingTitle, formatFloorNumeral } from '../ui/buildingColors'
import { Plate } from '../ui/Plate'

interface SearchBarProps {
  levels: LevelOut[]
  onSelectPlace: (place: PlaceOut) => void
  onClose?: () => void
  autoFocus?: boolean
  placeholder?: string
}

export function SearchBar({
  levels,
  onSelectPlace,
  onClose,
  autoFocus = false,
  placeholder = 'Search places, e.g. 4.5',
}: SearchBarProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceOut[]>([])
  const [loading, setLoading] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [searched, setSearched] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setResults([])
      setSearched(false)
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const res = await searchPlaces(q, undefined, 12, ctrl.signal)
        setResults(res)
        setActiveIdx(0)
        setSearched(true)
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setResults([])
          setSearched(true)
        }
      } finally {
        setLoading(false)
      }
    }, 150)

    return () => {
      window.clearTimeout(timer)
      ctrl.abort()
    }
  }, [query])

  const levelMap = new Map(levels.map((l) => [l.id, l]))

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault()
      onSelectPlace(results[activeIdx])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose?.()
    }
  }

  return (
    <div className="w-full relative" data-testid="search-bar">
      <Plate variant="dark" className="flex items-center gap-2 px-3 min-h-[48px]">
        <Search className="w-4 h-4 text-[#A9B6C2] shrink-0" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Search places"
          className="ct-body flex-1 bg-transparent text-[16px] text-[#F6F7F4] placeholder:text-[#A9B6C2] focus:outline-none min-w-0 py-2"
        />
        {(query || onClose) && (
          <button
            type="button"
            onClick={() => {
              if (query) {
                setQuery('')
              } else {
                onClose?.()
              }
            }}
            aria-label={query ? 'Clear search' : 'Close search'}
            className="ct-focus-ring min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[10px] text-[#A9B6C2] hover:text-[#F6F7F4] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </Plate>

      {(loading || searched) && query.trim() !== '' && (
        <Plate
          variant="dark"
          data-testid="search-results"
          className="mt-2 max-h-[320px] overflow-y-auto divide-y divide-[rgba(246,247,244,0.12)]"
        >
          {loading && (
            <div className="px-4 py-3 text-[14px] text-[#A9B6C2]">Searching…</div>
          )}
          {!loading && results.length === 0 && (
            <div className="px-4 py-4 text-[14px] text-[#A9B6C2]" data-testid="search-empty">
              No places match "{query.trim()}". Try a room number like 4.5.
            </div>
          )}
          {!loading &&
            results.map((pl, idx) => {
              const lvl = levelMap.get(pl.level_id)
              const zone = lvl?.zone ?? pl.building_id ?? ''
              const band = buildingBandColors(zone)[0]
              const bTitle = formatBuildingTitle(zone, lvl?.name)
              const fl = lvl ? formatFloorNumeral(lvl.floor, lvl.zone) : null
              const active = idx === activeIdx

              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onSelectPlace(pl)}
                  className={`ct-focus-ring w-full text-left px-4 py-3 min-h-[48px] flex items-center justify-between gap-3 cursor-pointer ${
                    active ? 'bg-white/10' : 'hover:bg-white/5'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="ct-display font-semibold text-[16px] text-[#F6F7F4] truncate">
                      {pl.name}
                    </div>
                    {pl.category && (
                      <div className="ct-body text-[13px] text-[#A9B6C2] truncate">
                        {pl.category}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {bTitle && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1D2A36] border border-[rgba(246,247,244,0.2)] px-2.5 py-0.5 text-[12px] text-[#F6F7F4]">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: band }}
                          aria-hidden="true"
                        />
                        <span>{bTitle}</span>
                      </span>
                    )}
                    {fl && (
                      <span className="ct-display text-[13px] font-semibold text-[#A9B6C2]">
                        {fl.numeral === 'Out' ? 'Outdoors' : `Floor ${fl.numeral}`}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
        </Plate>
      )}
    </div>
  )
}
