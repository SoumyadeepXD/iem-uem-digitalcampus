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

const JUNCTION_STEP_M = 0.5

export function findLiftZoneMoves(
  path: PathOut | null | undefined,
  idx: number,
  liftZoneM = 3.0,
  pathCache?: Map<string, PathOut>,
): ComputedMove[] {
  if (!path || !path.nodes[idx]) return []
  const paths = new Map<string, PathOut>(pathCache)
  paths.set(path.id, path)

  const bestDist = new Map<string, number>()
  const startKey = `${path.id}:${idx}`
  bestDist.set(startKey, 0)
  const queue: Array<{ pathId: string; idx: number; dist: number }> = [
    { pathId: path.id, idx, dist: 0 },
  ]

  const found: ComputedMove[] = []
  const seenMoves = new Set<string>()

  while (queue.length > 0) {
    queue.sort((a, b) => a.dist - b.dist)
    const cur = queue.shift()!
    const curKey = `${cur.pathId}:${cur.idx}`
    if (cur.dist > liftZoneM) break
    if (cur.dist > (bestDist.get(curKey) ?? Infinity) + 1e-9) continue

    const curPath = paths.get(cur.pathId)
    if (!curPath || !curPath.nodes[cur.idx]) continue

    const curMoves = getMoves(curPath, cur.idx)
    for (const m of curMoves) {
      if (m.k === 'lift' || m.k === 'stairs') {
        const mKey = `${m.k}:${m.to}`
        if (!seenMoves.has(mKey)) {
          seenMoves.add(mKey)
          found.push(m)
        }
      }
    }

    const curS = Number(curPath.nodes[cur.idx][3])
    const relax = (nextPathId: string, nextIdx: number, nextDist: number) => {
      if (nextDist > liftZoneM + 1e-9) return
      const nKey = `${nextPathId}:${nextIdx}`
      if (nextDist < (bestDist.get(nKey) ?? Infinity) - 1e-9) {
        bestDist.set(nKey, nextDist)
        queue.push({ pathId: nextPathId, idx: nextIdx, dist: nextDist })
      }
    }

    if (cur.idx + 1 < curPath.nodes.length) {
      const nextS = Number(curPath.nodes[cur.idx + 1][3])
      relax(cur.pathId, cur.idx + 1, cur.dist + Math.abs(nextS - curS))
    }
    if (cur.idx - 1 >= 0) {
      const prevS = Number(curPath.nodes[cur.idx - 1][3])
      relax(cur.pathId, cur.idx - 1, cur.dist + Math.abs(curS - prevS))
    }

    const explicit = curPath.moves?.[String(cur.idx)] ?? []
    for (const m of explicit) {
      if (m.k !== 'junction') continue
      const [tPathId, tIdxStr] = m.to.split(':')
      const tIdx = Number.parseInt(tIdxStr ?? '', 10)
      const tPath = paths.get(tPathId)
      if (!tPath || Number.isNaN(tIdx) || !tPath.nodes[tIdx]) continue
      relax(tPathId, tIdx, cur.dist + JUNCTION_STEP_M)
    }
  }

  return found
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
  seedMoves: ComputedMove[] = [],
): ReachableFloor[] {
  const levelMap = new Map(levels.map((l) => [l.id, l]))
  const startLvl = levelMap.get(startLevelId)
  const startOrder = startLvl?.order ?? 0

  const visitedLevels = new Set<string>([startLevelId])
  const queue: Array<{ pathId: string; firstMove: ComputedMove | null }> = [
    { pathId: startPathId, firstMove: null },
  ]
  const results: ReachableFloor[] = []

  for (const sm of seedMoves) {
    if (sm.k !== 'lift') continue
    const targetPath = sm.to.split(':')[0] ?? ''
    const targetLvlId = levelIdFromPathId(targetPath)
    const targetLvl = levelMap.get(targetLvlId)
    if (!targetLvl || visitedLevels.has(targetLvlId)) continue
    visitedLevels.add(targetLvlId)
    results.push({
      level: targetLvl,
      targetNodeId: sm.to,
      floorsCrossed: Math.max(1, Math.abs(targetLvl.order - startOrder)),
      firstMove: sm,
    })
    queue.push({ pathId: targetPath, firstMove: sm })
  }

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

function defaultLobbyNodeForLevel(levelId: string): string {
  if (levelId === 'block23_f4') return 'block23_f4_path11:0000'
  return `${levelId}_path01:0000`
}

function sameBuildingGroup(zoneA: string, zoneB: string): boolean {
  const a = zoneA.toLowerCase()
  const b = zoneB.toLowerCase()
  if ((a === 'block23' || a === 'block3') && (b === 'block23' || b === 'block3')) return true
  return a === b
}

export function buildingVerticalOptions(
  currentLevel: LevelOut | undefined,
  levels: LevelOut[],
): LiftOptionsResult {
  if (!currentLevel || currentLevel.kind !== 'floor') {
    return { mode: null, currentNumeral: 'Out', currentOrder: 0, up: null, down: null }
  }
  const fl = formatFloorNumeral(currentLevel.floor, currentLevel.zone)
  const mode: 'lift' | 'stairs' =
    currentLevel.zone.toLowerCase() === 'block1' ? 'stairs' : 'lift'

  const siblings = levels
    .filter((l) => l.kind === 'floor' && sameBuildingGroup(l.zone, currentLevel.zone))
    .sort((a, b) => a.order - b.order)

  const upLvl = siblings.find((l) => l.order > currentLevel.order) ?? null
  const downLvl = [...siblings].reverse().find((l) => l.order < currentLevel.order) ?? null

  const makeOpt = (dest: LevelOut | null): VerticalDirectionOption | null => {
    if (!dest) return null
    const targetNode = defaultLobbyNodeForLevel(dest.id)
    return {
      move: {
        k: mode,
        to: targetNode,
        b: 0,
        label: `${mode === 'lift' ? 'Lift' : 'Stairs'} to ${floorLabelShort(dest).toLowerCase()}`,
        rw: false,
        rel: 0,
        bucket: 'ahead',
      },
      destLevel: dest,
      label: floorLabelShort(dest),
      floorsCrossed: Math.max(1, Math.abs(dest.order - currentLevel.order)),
    }
  }

  return {
    mode,
    currentNumeral: fl.numeral,
    currentOrder: currentLevel.order,
    up: makeOpt(upLvl),
    down: makeOpt(downLvl),
  }
}

export function buildingReachableFloors(
  currentLevel: LevelOut | undefined,
  levels: LevelOut[],
): ReachableFloor[] {
  if (!currentLevel || currentLevel.kind !== 'floor') return []
  const mode: 'lift' | 'stairs' =
    currentLevel.zone.toLowerCase() === 'block1' ? 'stairs' : 'lift'
  if (mode !== 'lift') return []

  return levels
    .filter(
      (l) =>
        l.kind === 'floor' &&
        l.id !== currentLevel.id &&
        sameBuildingGroup(l.zone, currentLevel.zone),
    )
    .sort((a, b) => a.order - b.order)
    .map((l) => {
      const targetNodeId = defaultLobbyNodeForLevel(l.id)
      return {
        level: l,
        targetNodeId,
        floorsCrossed: Math.max(1, Math.abs(l.order - currentLevel.order)),
        firstMove: {
          k: 'lift' as const,
          to: targetNodeId,
          b: 0,
          label: `Lift to ${floorLabelShort(l).toLowerCase()}`,
          rw: false,
          rel: 0,
          bucket: 'ahead' as const,
        },
      }
    })
}
