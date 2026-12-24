import type { LevelOut } from '../api/client'

export function unitScale(level: Pick<LevelOut, 'tiles'>): number {
  return level.tiles ? 2 ** level.tiles.max_zoom : 1
}

export function toLatLng(level: Pick<LevelOut, 'tiles'>, x: number, y: number): [number, number] {
  const s = unitScale(level)
  return [-y / s, x / s]
}

export function fromLatLng(
  level: Pick<LevelOut, 'tiles'>,
  lat: number,
  lng: number,
): [number, number] {
  const s = unitScale(level)
  return [lng * s, -lat * s]
}
