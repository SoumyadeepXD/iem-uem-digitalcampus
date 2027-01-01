import type { ComputedMove } from '../lib/moves'
import { formatFloorNumeral } from '../ui/buildingColors'

export interface DescribeViewInput {
  zone: string
  floor: string
  levelName?: string
  labelEnd?: string
  nearestPlaceName?: string | null
  nearestPlaceDistM?: number | null
  nearestPlaceMaxM?: number
  moves: ComputedMove[]
}

function directionPhrase(rel: number): string {
  if (Math.abs(rel) <= 25) return 'Ahead'
  if (rel > 25 && rel <= 70) return 'Ahead on the right'
  if (rel > 70 && rel <= 135) return 'On the right'
  if (rel < -25 && rel >= -70) return 'Ahead on the left'
  if (rel < -70 && rel >= -135) return 'On the left'
  return 'Behind you'
}

export function buildDescribeViewSentence(input: DescribeViewInput): string {
  const fl = formatFloorNumeral(input.floor, input.zone)
  const floorPart = fl.numeral === 'Out' ? 'Outdoors' : `Floor ${fl.numeral}`
  const hasNearPlace =
    Boolean(input.nearestPlaceName) &&
    input.nearestPlaceDistM != null &&
    input.nearestPlaceDistM <= (input.nearestPlaceMaxM ?? 10)

  const wherePart = hasNearPlace
    ? input.nearestPlaceName!
    : input.labelEnd
      ? input.labelEnd.charAt(0).toLowerCase() + input.labelEnd.slice(1)
      : ''

  const parts: string[] = [wherePart ? `${floorPart}, ${wherePart}.` : `${floorPart}.`]

  for (const m of input.moves) {
    if (m.k === 'forward' || m.k === 'back') continue
    if (m.k === 'lift') {
      parts.push(`Lift ${directionPhrase(m.rel).toLowerCase()}.`)
      continue
    }
    if (m.k === 'stairs') {
      parts.push(`Stairs ${directionPhrase(m.rel).toLowerCase()}.`)
      continue
    }
    if (m.k === 'junction' || m.k === 'entrance') {
      const label = (m.label || 'path').replace(/^Toward\s+/i, '')
      parts.push(`${directionPhrase(m.rel)}: ${label}.`)
    }
  }

  return parts.join(' ')
}

export function speakText(text: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false
  try {
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    window.speechSynthesis.speak(utter)
    return true
  } catch {
    return false
  }
}
