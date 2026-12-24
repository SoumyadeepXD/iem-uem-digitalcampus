import { create } from 'zustand'
import {
  DEFAULT_VIEWER_CONFIG,
  fetchLevels,
  fetchPath,
  fetchSettings,
  type LevelOut,
  type PathOut,
  type RouteResponse,
  type ViewerConfig,
} from '../api/client'

export interface AutoWalkState {
  playing: boolean
  index: number
  nodes: string[]
}

export interface ViewerState {
  nodeId: string | null
  pathCache: Map<string, PathOut>
  levels: LevelOut[]
  viewerConfig: ViewerConfig
  startNode: string | null
  route: RouteResponse | null
  autoWalk: AutoWalkState
  minimapMode: 'heading_up' | 'north_up'
  lastDir: 1 | -1
  loadingPath: boolean
  error: string | null

  initLoaded: boolean
  loadInit: () => Promise<void>
  ensurePath: (pathId: string) => Promise<PathOut>
  setNodeId: (nodeId: string, dir?: 1 | -1) => Promise<void>
  setMinimapMode: (mode: 'heading_up' | 'north_up') => void
  setRoute: (route: RouteResponse | null, nodes?: string[]) => void
  setAutoWalk: (patch: Partial<AutoWalkState>) => void
  clearError: () => void
}

const inFlightPaths = new Map<string, Promise<PathOut>>()

export function parseNodeId(nodeId: string): { pathId: string; idx: number } | null {
  const sep = nodeId.lastIndexOf(':')
  if (sep <= 0) return null
  const pathId = nodeId.slice(0, sep)
  const idx = Number.parseInt(nodeId.slice(sep + 1), 10)
  if (!Number.isFinite(idx) || idx < 0) return null
  return { pathId, idx }
}

export function formatNodeId(pathId: string, idx: number): string {
  return `${pathId}:${String(idx).padStart(4, '0')}`
}

export const useViewerStore = create<ViewerState>((set, get) => ({
  nodeId: null,
  pathCache: new Map<string, PathOut>(),
  levels: [],
  viewerConfig: DEFAULT_VIEWER_CONFIG,
  startNode: null,
  route: null,
  autoWalk: { playing: false, index: 0, nodes: [] },
  minimapMode: 'heading_up',
  lastDir: 1,
  loadingPath: false,
  error: null,
  initLoaded: false,

  loadInit: async () => {
    if (get().initLoaded) return
    try {
      const [levels, settings] = await Promise.all([fetchLevels(), fetchSettings()])
      set({
        levels,
        startNode: settings.start_node,
        viewerConfig: settings.viewer ?? DEFAULT_VIEWER_CONFIG,
        initLoaded: true,
      })
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to load campus data' })
    }
  },

  ensurePath: async (pathId: string) => {
    const cached = get().pathCache.get(pathId)
    if (cached) return cached

    const existing = inFlightPaths.get(pathId)
    if (existing) return existing

    const promise = fetchPath(pathId)
      .then((pathData) => {
        const nextCache = new Map(get().pathCache)
        nextCache.set(pathId, pathData)
        set({ pathCache: nextCache })
        return pathData
      })
      .finally(() => {
        inFlightPaths.delete(pathId)
      })

    inFlightPaths.set(pathId, promise)
    return promise
  },

  setNodeId: async (nodeId: string, dir?: 1 | -1) => {
    const parsed = parseNodeId(nodeId)
    if (!parsed) {
      set({ error: `Invalid node id: ${nodeId}` })
      return
    }
    const prev = get().nodeId ? parseNodeId(get().nodeId!) : null
    let nextDir = dir ?? get().lastDir
    if (!dir && prev && prev.pathId === parsed.pathId) {
      if (parsed.idx > prev.idx) nextDir = 1
      else if (parsed.idx < prev.idx) nextDir = -1
    } else if (!dir && prev && prev.pathId !== parsed.pathId) {
      nextDir = 1
    }

    set({ loadingPath: !get().pathCache.has(parsed.pathId), error: null })
    try {
      const pathData = await get().ensurePath(parsed.pathId)
      if (parsed.idx >= pathData.node_count) {
        set({ loadingPath: false, error: `Node ${nodeId} not found` })
        return
      }
      set({
        nodeId: formatNodeId(parsed.pathId, parsed.idx),
        lastDir: nextDir,
        loadingPath: false,
      })
    } catch (err) {
      set({
        loadingPath: false,
        error: err instanceof Error ? err.message : 'Failed to load node',
      })
    }
  },

  setMinimapMode: (mode) => set({ minimapMode: mode }),
  setRoute: (route, nodes = []) =>
    set({ route, autoWalk: { playing: false, index: 0, nodes } }),
  setAutoWalk: (patch) => set((s) => ({ autoWalk: { ...s.autoWalk, ...patch } })),
  clearError: () => set({ error: null }),
}))
