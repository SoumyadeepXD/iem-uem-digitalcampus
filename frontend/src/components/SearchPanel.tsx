import { useEffect, useRef, useState } from 'react'
import { searchPlaces, type LevelOut, type PlaceOut } from '../api/client'

interface SearchPanelProps {
  levels: LevelOut[]
  canNavigate: boolean
  onGoToNode: (nodeId: string) => void
  onNavigateToPlace: (place: PlaceOut, accessible: boolean) => void
  onClose: () => void
}

export function SearchPanel({
  levels,
  canNavigate,
  onGoToNode,
  onNavigateToPlace,
  onClose,
}: SearchPanelProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceOut[]>([])
  const [loading, setLoading] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [selected, setSelected] = useState<PlaceOut | null>(null)
  const [accessible, setAccessible] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const res = await searchPlaces(query, undefined, 10, ctrl.signal)
        setResults(res)
        setActiveIdx(0)
      } catch {
        // ignore abort
      } finally {
        setLoading(false)
      }
    }, 150)
    return () => {
      window.clearTimeout(timer)
      ctrl.abort()
    }
  }, [query])

  const levelName = (lvlId: string) => levels.find((l) => l.id === lvlId)?.name ?? lvlId

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault()
      setSelected(results[activeIdx])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div
      className="w-[calc(100vw-24px)] sm:w-80 rounded-2xl bg-neutral-900/95 border border-white/15 shadow-2xl backdrop-blur-md overflow-hidden text-neutral-100"
      role="dialog"
      aria-label="Search places"
    >
      <div className="flex items-center gap-2 p-2.5 border-b border-white/10">
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelected(null)
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search places, labs, halls…"
          aria-label="Search places"
          className="flex-1 bg-neutral-800/90 text-sm text-white placeholder-neutral-400 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          className="px-2.5 py-2 rounded-lg text-xs text-neutral-300 hover:bg-neutral-800"
        >
          ✕
        </button>
      </div>

      {selected ? (
        <div className="p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-semibold text-base text-white">{selected.name}</h3>
              <p className="text-xs text-neutral-400">
                {selected.category} · {levelName(selected.level_id)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs text-sky-400 hover:text-sky-300"
            >
              Back
            </button>
          </div>
          {selected.description && (
            <p className="text-xs text-neutral-300">{selected.description}</p>
          )}
          {canNavigate && (
            <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={accessible}
                onChange={(e) => setAccessible(e.target.checked)}
                className="rounded border-neutral-600 bg-neutral-800 text-sky-500"
              />
              Accessible route (no stairs)
            </label>
          )}
          <div className="flex items-center gap-2 pt-1">
            {selected.node_id && (
              <button
                type="button"
                onClick={() => {
                  onGoToNode(selected.node_id!)
                  onClose()
                }}
                className="flex-1 px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-medium text-white transition"
              >
                Go to
              </button>
            )}
            {canNavigate && (
              <button
                type="button"
                onClick={() => {
                  onNavigateToPlace(selected, accessible)
                  onClose()
                }}
                className="flex-1 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white transition"
              >
                Navigate here
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul className="max-h-64 overflow-y-auto divide-y divide-white/5" role="listbox">
          {loading && results.length === 0 && (
            <li className="px-3.5 py-3 text-xs text-neutral-400">Searching…</li>
          )}
          {!loading && results.length === 0 && (
            <li className="px-3.5 py-3 text-xs text-neutral-400">No matching places</li>
          )}
          {results.map((pl, idx) => (
            <li key={pl.id}>
              <button
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                onClick={() => setSelected(pl)}
                className={`w-full text-left px-3.5 py-2.5 transition ${
                  idx === activeIdx ? 'bg-sky-600/25' : 'hover:bg-neutral-800/80'
                }`}
              >
                <div className="text-sm font-medium text-white">{pl.name}</div>
                <div className="text-xs text-neutral-400">
                  {pl.category} · {levelName(pl.level_id)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
