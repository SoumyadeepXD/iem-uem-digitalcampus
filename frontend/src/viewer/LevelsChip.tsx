import { ArrowUpDown, DoorOpen, Footprints } from 'lucide-react'
import type { LevelOut, PathOut } from '../api/client'
import type { ComputedMove } from '../lib/moves'
import { Chip } from '../ui/Chip'
import { formatFloorNumeral } from '../ui/buildingColors'

export interface FallbackFloorTarget {
  level: LevelOut
  direction: 'up' | 'down'
  label: string
}

const LOBBY_PATH_RE = /_path(?:01|11)(?:_rev)?$/

export function getEndFallbackFloors(
  pathId: string,
  currentLevel: LevelOut | undefined,
  allLevels: LevelOut[],
  isAtEnd: boolean,
  hasVerticalMove: boolean,
  explicitTargetLevels: Set<string> = new Set(),
): FallbackFloorTarget[] {
  if (
    !isAtEnd ||
    hasVerticalMove ||
    !currentLevel ||
    currentLevel.kind !== 'floor' ||
    !LOBBY_PATH_RE.test(pathId)
  ) {
    return []
  }

  const sameGroup = (l: LevelOut) => {
    if (l.kind !== 'floor' || l.id === currentLevel.id) return false
    if (l.zone === currentLevel.zone) return true
    const pair = new Set([l.zone, currentLevel.zone])
    return pair.has('block23') && pair.has('block3')
  }

  const candidates = allLevels.filter(sameGroup).sort((a, b) => a.order - b.order)
  const up = candidates.find((l) => l.order > currentLevel.order)
  const down = [...candidates].reverse().find((l) => l.order < currentLevel.order)

  const out: FallbackFloorTarget[] = []
  if (up && !explicitTargetLevels.has(up.id)) {
    const fl = formatFloorNumeral(up.floor, up.zone)
    out.push({
      level: up,
      direction: 'up',
      label: `Stairs / Lift to ${fl.numeral === 'Out' ? 'Grounds' : `Floor ${fl.numeral}`}`,
    })
  }
  if (down && !explicitTargetLevels.has(down.id)) {
    const fl = formatFloorNumeral(down.floor, down.zone)
    out.push({
      level: down,
      direction: 'down',
      label: `Stairs / Lift to ${fl.numeral === 'Out' ? 'Grounds' : `Floor ${fl.numeral}`}`,
    })
  }
  return out
}

function levelIdFromPathId(pathId: string): string {
  const m = pathId.match(/^([A-Za-z][A-Za-z0-9]*_(?:g|f\d{1,2}|b\d|na))_path/)
  return m ? m[1] : ''
}

export function hasSiblingLobbyJunction(currentPath?: PathOut | null): boolean {
  if (!currentPath?.moves) return false
  const curLvl = levelIdFromPathId(currentPath.id)
  if (!curLvl) return false
  for (const list of Object.values(currentPath.moves)) {
    for (const m of list) {
      if (m.k === 'junction') {
        const targetPath = m.to.split(':')[0] ?? ''
        if (levelIdFromPathId(targetPath) === curLvl && LOBBY_PATH_RE.test(targetPath)) {
          return true
        }
      }
    }
  }
  return false
}

export function collectExplicitVerticalLevels(currentPath?: PathOut | null): Set<string> {
  const out = new Set<string>()
  if (!currentPath?.moves) return out
  for (const list of Object.values(currentPath.moves)) {
    for (const m of list) {
      if (m.k === 'lift' || m.k === 'stairs') {
        const targetPath = m.to.split(':')[0] ?? ''
        const lvl = levelIdFromPathId(targetPath)
        if (lvl) out.add(lvl)
      }
    }
  }
  return out
}

interface LevelsChipProps {
  moves: ComputedMove[]
  currentPath?: PathOut | null
  currentLevel?: LevelOut
  allLevels?: LevelOut[]
  isAtEnd?: boolean
  onTakeMove: (move: ComputedMove) => void
  onGoToLevel?: (level: LevelOut) => void
}

export function mergeVerticalMoves(moves: ComputedMove[]): ComputedMove[] {
  const vertical = moves.filter(
    (m) => m.k === 'lift' || m.k === 'stairs' || m.k === 'entrance',
  )
  const byTarget = new Map<string, ComputedMove[]>()
  for (const m of vertical) {
    const list = byTarget.get(m.to) ?? []
    list.push(m)
    byTarget.set(m.to, list)
  }

  const out: ComputedMove[] = []
  for (const group of byTarget.values()) {
    const hasLift = group.some((m) => m.k === 'lift')
    const hasStairs = group.some((m) => m.k === 'stairs')
    if (hasLift && hasStairs) {
      const first = group[0]
      const targetPath = first.to.split(':')[0] ?? ''
      const lvl = levelIdFromPathId(targetPath)
      const floorCode = lvl.includes('_') ? lvl.split('_').pop() ?? '' : ''
      const floorLabel =
        floorCode === 'g'
          ? 'ground floor'
          : floorCode.startsWith('f')
            ? `floor ${floorCode.slice(1)}`
            : first.label.replace(/^(Lift\/Stairs|Lift|Stairs)\s+to\s+/i, '').toLowerCase()
      out.push({
        ...first,
        k: 'lift',
        label: `Lift or stairs to ${floorLabel}`,
      })
    } else {
      out.push(group[0])
    }
  }
  return out
}

export function LevelsChip({
  moves,
  currentPath,
  currentLevel,
  allLevels = [],
  isAtEnd = false,
  onTakeMove,
  onGoToLevel,
}: LevelsChipProps) {
  const verticalMoves = mergeVerticalMoves(moves)
  const hasStairsOrLift = moves.some((m) => m.k === 'lift' || m.k === 'stairs')
  const coveredBySibling = hasSiblingLobbyJunction(currentPath)
  const explicitTargetLevels = collectExplicitVerticalLevels(currentPath)
  const fallbacks =
    onGoToLevel && currentPath && !coveredBySibling
      ? getEndFallbackFloors(
          currentPath.id,
          currentLevel,
          allLevels,
          isAtEnd,
          hasStairsOrLift,
          explicitTargetLevels,
        )
      : []

  if (verticalMoves.length === 0 && fallbacks.length === 0) return null

  return (
    <div
      className="flex flex-wrap justify-end gap-2"
      aria-label="Level and entrance shortcuts"
      data-testid="levels-chip-row"
    >
      {verticalMoves.map((m) => (
        <Chip key={`${m.k}:${m.to}`} bandColor="#8DB7AE" onClick={() => onTakeMove(m)}>
          {m.k === 'lift' && <ArrowUpDown className="w-4 h-4 shrink-0" aria-hidden="true" />}
          {m.k === 'stairs' && <Footprints className="w-4 h-4 shrink-0" aria-hidden="true" />}
          {m.k === 'entrance' && <DoorOpen className="w-4 h-4 shrink-0" aria-hidden="true" />}
          <span>{m.label || m.k}</span>
        </Chip>
      ))}
      {fallbacks.map((fb) => (
        <Chip
          key={`end-${fb.level.id}`}
          bandColor="#8DB7AE"
          data-testid={`end-stairs-lift-${fb.direction}`}
          onClick={() => onGoToLevel?.(fb.level)}
        >
          <ArrowUpDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          <Footprints className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{fb.label}</span>
        </Chip>
      ))}
    </div>
  )
}
