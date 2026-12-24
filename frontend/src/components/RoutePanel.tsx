import type { RouteResponse } from '../api/client'

interface RoutePanelProps {
  route: RouteResponse
  currentNodeId: string | null
  playing: boolean
  arrived: boolean
  onTogglePlay: () => void
  onSelectStep: (nodeId: string) => void
  onClear: () => void
}

function formatEta(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`
  const mins = Math.floor(seconds / 60)
  const secs = Math.round(seconds % 60)
  return secs > 0 ? `${mins}m ${secs}s` : `${mins} min`
}

export function RoutePanel({
  route,
  currentNodeId,
  playing,
  arrived,
  onTogglePlay,
  onSelectStep,
  onClear,
}: RoutePanelProps) {
  return (
    <div
      className="w-[calc(100vw-24px)] sm:w-80 rounded-2xl bg-neutral-900/95 border border-white/15 shadow-2xl backdrop-blur-md overflow-hidden text-neutral-100"
      aria-label="Route directions"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/10">
        <div>
          <div className="text-sm font-semibold text-white">
            {Math.round(route.distance_m)} m · {formatEta(route.est_seconds)}
          </div>
          <div className="text-[11px] text-neutral-400">
            {arrived ? 'You have arrived' : playing ? 'Auto-walking…' : 'Route ready'}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white transition"
          >
            {playing ? 'Pause' : arrived ? 'Replay' : 'Auto-walk'}
          </button>
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear route"
            className="px-2 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-300"
          >
            ✕
          </button>
        </div>
      </div>

      <ol className="max-h-52 overflow-y-auto divide-y divide-white/5">
        {route.instructions.map((inst, i) => {
          const isCurrent = inst.node_id === currentNodeId
          return (
            <li key={`${inst.node_id}:${i}`}>
              <button
                type="button"
                onClick={() => onSelectStep(inst.node_id)}
                className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 text-xs transition ${
                  isCurrent ? 'bg-sky-600/25 text-white' : 'hover:bg-neutral-800/80 text-neutral-200'
                }`}
              >
                <span className="font-medium">{inst.text}</span>
                {inst.distance_m > 0 && (
                  <span className="text-neutral-400 shrink-0">{Math.round(inst.distance_m)} m</span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
