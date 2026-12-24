import type { components } from './schema'

export type LevelOut = components['schemas']['LevelOut']
export type LevelOverview = components['schemas']['LevelOverview']
export type PathOut = components['schemas']['PathOut']
export type NodeOut = components['schemas']['NodeOut']
export type MoveOut = components['schemas']['MoveOut']
export type NearestNodeOut = components['schemas']['NearestNodeOut']
export type PlaceOut = components['schemas']['PlaceOut']
export type BuildingOut = components['schemas']['BuildingOut']
export type RouteResponse = components['schemas']['RouteResponse']
export type RouteSegment = components['schemas']['RouteSegment']
export type RouteTransition = components['schemas']['RouteTransition']
export type RouteInstruction = components['schemas']['RouteInstruction']

export interface ViewerConfig {
  crossfade_ms: number
  prefetch_ahead: number
  image_cache_size: number
  hold_walk_interval_ms: number
  autowalk_speed_mps: number
  autowalk_min_interval_ms: number
  near_place_m: number
}

export interface PublicSettings {
  start_node: string | null
  viewer: ViewerConfig
}

export const DEFAULT_VIEWER_CONFIG: ViewerConfig = {
  crossfade_ms: 150,
  prefetch_ahead: 5,
  image_cache_size: 80,
  hold_walk_interval_ms: 250,
  autowalk_speed_mps: 2.0,
  autowalk_min_interval_ms: 150,
  near_place_m: 10,
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      if (body && typeof body.detail === 'string') {
        detail = body.detail
      }
    } catch {
      // ignore parse errors
    }
    throw new Error(`${res.status}: ${detail}`)
  }
  return res.json() as Promise<T>
}

export function fetchSettings(signal?: AbortSignal): Promise<PublicSettings> {
  return getJson<PublicSettings>('/api/settings', signal)
}

export function fetchLevels(signal?: AbortSignal): Promise<LevelOut[]> {
  return getJson<LevelOut[]>('/api/levels', signal)
}

export function fetchLevelOverview(levelId: string, signal?: AbortSignal): Promise<LevelOverview> {
  return getJson<LevelOverview>(`/api/levels/${encodeURIComponent(levelId)}/overview`, signal)
}

export function fetchPath(pathId: string, signal?: AbortSignal): Promise<PathOut> {
  return getJson<PathOut>(`/api/paths/${encodeURIComponent(pathId)}`, signal)
}

export function fetchNode(nodeId: string, signal?: AbortSignal): Promise<NodeOut> {
  return getJson<NodeOut>(`/api/nodes/${encodeURIComponent(nodeId)}`, signal)
}

export function fetchNearest(
  levelId: string,
  x: number,
  y: number,
  limit = 1,
  signal?: AbortSignal,
): Promise<NearestNodeOut[]> {
  const q = new URLSearchParams({
    level: levelId,
    x: String(x),
    y: String(y),
    limit: String(limit),
  })
  return getJson<NearestNodeOut[]>(`/api/nearest?${q.toString()}`, signal)
}

export function searchPlaces(
  query: string,
  level?: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<PlaceOut[]> {
  const q = new URLSearchParams({ q: query, limit: String(limit) })
  if (level) q.set('level', level)
  return getJson<PlaceOut[]>(`/api/places?${q.toString()}`, signal)
}

export function fetchPlace(placeId: string, signal?: AbortSignal): Promise<PlaceOut> {
  return getJson<PlaceOut>(`/api/places/${encodeURIComponent(placeId)}`, signal)
}

export function fetchBuildings(signal?: AbortSignal): Promise<BuildingOut[]> {
  return getJson<BuildingOut[]>('/api/buildings', signal)
}

export function fetchBuilding(buildingId: string, signal?: AbortSignal): Promise<BuildingOut> {
  return getJson<BuildingOut>(`/api/buildings/${encodeURIComponent(buildingId)}`, signal)
}

export function fetchRoute(
  from: string,
  to: string,
  accessible = false,
  signal?: AbortSignal,
): Promise<RouteResponse> {
  const q = new URLSearchParams({
    from,
    to,
    accessible: accessible ? 'true' : 'false',
  })
  return getJson<RouteResponse>(`/api/route?${q.toString()}`, signal)
}
