import type { LevelOut, PathOut } from '../../api/client'
import { getMoves, type ComputedMove } from '../../lib/moves'
import { formatFloorNumeral } from '../../ui/buildingColors'

export interface LiftTimeline {
  fromFloor: number
  toFloor: number
  floorsCrossed: number
  closeStart: number
  closeMs: number
  swapAt: number
  tickMs: number
  travelStart: number
  travelMs: number
  ticks: number[]
  arriveAt: number
  flashMs: number
  dingAt: number
  openStart: number
  openMs: number
  totalMs: number
}

export function buildLiftTimeline(
  fromFloor: number,
  toFloor: number,
  floorsCrossedInput?: number,
): LiftTimeline {
  const floorsCrossed = Math.max(1, floorsCrossedInput ?? Math.abs(toFloor - fromFloor))
  const closeStart = 0
  const closeMs = 650
  const swapAt = 650
  const tickMs = Math.min(450, Math.floor(1400 / floorsCrossed))
  const travelStart = 650
  const travelMs = floorsCrossed * tickMs

  const ticks: number[] = []
  const step = toFloor >= fromFloor ? 1 : -1
  for (let i = 1; i <= floorsCrossed; i++) {
    ticks.push(fromFloor + step * i)
  }

  const arriveAt = travelStart + travelMs
  const flashMs = 120
  const dingAt = arriveAt
  const openStart = arriveAt + 150
  const openMs = 800
  const totalMs = openStart + openMs

  return {
    fromFloor,
    toFloor,
    floorsCrossed,
    closeStart,
    closeMs,
    swapAt,
    tickMs,
    travelStart,
    travelMs,
    ticks,
    arriveAt,
    flashMs,
    dingAt,
    openStart,
    openMs,
    totalMs,
  }
}

export function levelIdFromPathId(pathId: string): string {
  const m = pathId.match(/^([A-Za-z][A-Za-z0-9]*_(?:g|f\d{1,2}|b\d|na))_path/)
  return m ? m[1] : ''
}

export function floorOrderForLevel(lvl?: LevelOut): number {
  if (!lvl) return 0
  return lvl.order
}

export function floorLabelShort(lvl?: LevelOut): string {
  if (!lvl) return 'Floor'
  const fl = formatFloorNumeral(lvl.floor, lvl.zone)
  if (fl.numeral === 'Out') return 'Grounds'
  if (fl.numeral === 'G') return 'Ground floor'
  return `Floor ${fl.numeral}`
}

export function findLiftZoneMoves(
  path: PathOut | null | undefined,
  idx: number,
  liftZoneM = 3.0,
): ComputedMove[] {
  if (!path || !path.nodes[idx]) return []
  const curS = Number(path.nodes[idx][3])
  const direct = getMoves(path, idx).filter((m) => m.k === 'lift' || m.k === 'stairs')
  if (direct.length > 0) return direct

  // Check nearby nodes along the same path within liftZoneM
  let bestDist = Infinity
  let bestMoves: ComputedMove[] = []
  for (const [kIdxStr, rawList] of Object.entries(path.moves ?? {})) {
    const kIdx = Number.parseInt(kIdxStr, 10)
    const nRow = path.nodes[kIdx]
    if (!nRow) continue
    const dist = Math.abs(Number(nRow[3]) - curS)
    if (dist <= liftZoneM && dist < bestDist) {
      const verts = rawList.filter((m) => m.k === 'lift' || m.k === 'stairs')
      if (verts.length > 0) {
        bestDist = dist
        bestMoves = getMoves(path, kIdx).filter((m) => m.k === 'lift' || m.k === 'stairs')
      }
    }
  }
  return bestMoves
}

export interface VerticalDirectionOption {
  move: ComputedMove
  destLevel: LevelOut
  label: string
  floorsCrossed: number
}

export interface LiftOptionsResult {
  mode: 'lift' | 'stairs' | null
  currentNumeral: string
  currentOrder: number
  up: VerticalDirectionOption | null
  down: VerticalDirectionOption | null
}

export function liftOptions(
  moves: ComputedMove[],
  currentLevel: LevelOut | undefined,
  levels: LevelOut[],
): LiftOptionsResult {
  const fl = currentLevel
    ? formatFloorNumeral(currentLevel.floor, currentLevel.zone)
    : { numeral: 'G', subLabel: 'Floor' }
  const currentOrder = currentLevel?.order ?? 0
  const levelMap = new Map(levels.map((l) => [l.id, l]))

  const lifts = moves.filter((m) => m.k === 'lift')
  const stairs = moves.filter((m) => m.k === 'stairs')
  const activeList = lifts.length > 0 ? lifts : stairs
  const mode = lifts.length > 0 ? 'lift' : stairs.length > 0 ? 'stairs' : null

  if (!mode) {
    return { mode: null, currentNumeral: fl.numeral, currentOrder, up: null, down: null }
  }

  let up: VerticalDirectionOption | null = null
  let down: VerticalDirectionOption | null = null

  for (const m of activeList) {
    const targetPath = m.to.split(':')[0] ?? ''
    const destLvl = levelMap.get(levelIdFromPathId(targetPath))
    if (!destLvl) continue
    const diff = destLvl.order - currentOrder
    const opt: VerticalDirectionOption = {
      move: m,
      destLevel: destLvl,
      label: floorLabelShort(destLvl),
      floorsCrossed: Math.max(1, Math.abs(diff)),
    }
    if (diff > 0) {
      if (!up || destLvl.order < up.destLevel.order) up = opt
    } else if (diff < 0) {
      if (!down || destLvl.order > down.destLevel.order) down = opt
    }
  }

  return { mode, currentNumeral: fl.numeral, currentOrder, up, down }
}

export interface ReachableFloor {
  level: LevelOut
  targetNodeId: string
  floorsCrossed: number
  firstMove: ComputedMove
}

export function reachableLiftFloors(
  startPathId: string,
  startLevelId: string,
  pathCache: Map<string, PathOut>,
  levels: LevelOut[],
): ReachableFloor[] {
  const levelMap = new Map(levels.map((l) => [l.id, l]))
  const startLvl = levelMap.get(startLevelId)
  const startOrder = startLvl?.order ?? 0

  const visitedLevels = new Set<string>([startLevelId])
  const queue: Array<{ pathId: string; firstMove: ComputedMove | null }> = [
    { pathId: startPathId, firstMove: null },
  ]
  const results: ReachableFloor[] = []

  while (queue.length > 0) {
    const cur = queue.shift()!
    const p = pathCache.get(cur.pathId)
    if (!p) continue

    for (const [kIdxStr, list] of Object.entries(p.moves ?? {})) {
      const kIdx = Number.parseInt(kIdxStr, 10)
      const computed = getMoves(p, kIdx)
      for (let i = 0; i < list.length; i++) {
        const raw = list[i]
        if (raw.k !== 'lift') continue
        const targetPath = raw.to.split(':')[0] ?? ''
        const targetLvlId = levelIdFromPathId(targetPath)
        const targetLvl = levelMap.get(targetLvlId)
        if (!targetLvl || visitedLevels.has(targetLvlId)) continue
        visitedLevels.add(targetLvlId)
        const moveObj = computed.find((cm) => cm.k === 'lift' && cm.to === raw.to) ?? {
          k: 'lift' as const,
          to: raw.to,
          b: raw.b,
          label: raw.label,
          rw: raw.rw,
          rel: 0,
          bucket: 'ahead' as const,
        }
        const firstMove = cur.firstMove ?? moveObj
        results.push({
          level: targetLvl,
          targetNodeId: raw.to,
          floorsCrossed: Math.max(1, Math.abs(targetLvl.order - startOrder)),
          firstMove,
        })
        queue.push({ pathId: targetPath, firstMove })
      }
    }
  }

  return results.sort((a, b) => a.level.order - b.level.order)
}
