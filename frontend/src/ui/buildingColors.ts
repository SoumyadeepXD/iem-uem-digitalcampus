export interface FloorPlateModel {
  numeral: string
  subLabel: string
  bandColors: [string] | [string, string]
  line1: string
  line2: string
}

export interface FloorPlateInput {
  zone: string
  floor: string
  levelName?: string
  labelStart?: string
  labelEnd?: string
  nearestPlaceName?: string | null
  nearestPlaceDistM?: number | null
  nearestPlaceMaxM?: number
}

export function buildingBandColors(zoneOrId: string): [string] | [string, string] {
  const z = zoneOrId.toLowerCase()
  if (z === 'block23' || z === 'b23') return ['#E4572E', '#F2A71B']
  if (z === 'block1' || z === 'b1' || z === 'blocka') return ['#2F6FED']
  if (z === 'block2' || z === 'b2') return ['#E4572E']
  if (z === 'block3' || z === 'b3' || z === 'library') return ['#F2A71B']
  if (z === 'outdoor') return ['#0FA38F']
  return ['#2F6FED']
}

export function formatBuildingTitle(zone: string, levelName?: string): string {
  const z = zone.toLowerCase()
  if (z === 'block23' || z === 'b23') return 'B2 and B3'
  if (z === 'block1' || z === 'b1') return 'B1'
  if (z === 'block2' || z === 'b2') return 'B2'
  if (z === 'block3' || z === 'b3') return 'B3'
  if (z === 'outdoor') return 'Outdoors'
  if (levelName) {
    return levelName.replace(/\s*[-–—]\s*.*$/, '').trim()
  }
  return zone
}

export function formatFloorNumeral(floor: string, zone: string): { numeral: string; subLabel: string } {
  const f = floor.toLowerCase()
  if (zone.toLowerCase() === 'outdoor' || f === 'na') {
    return { numeral: 'Out', subLabel: 'Grounds' }
  }
  if (f === 'g') {
    return { numeral: 'G', subLabel: 'Floor' }
  }
  if (f.startsWith('f')) {
    return { numeral: f.slice(1), subLabel: 'Floor' }
  }
  if (f.startsWith('b')) {
    return { numeral: `B${f.slice(1)}`, subLabel: 'Level' }
  }
  return { numeral: floor, subLabel: 'Floor' }
}

export function buildFloorPlate(input: FloorPlateInput): FloorPlateModel {
  const { numeral, subLabel } = formatFloorNumeral(input.floor, input.zone)
  const bandColors = buildingBandColors(input.zone)
  const line1 = formatBuildingTitle(input.zone, input.levelName)

  const maxM = input.nearestPlaceMaxM ?? 10
  const hasNearPlace =
    Boolean(input.nearestPlaceName) &&
    input.nearestPlaceDistM != null &&
    input.nearestPlaceDistM <= maxM

  let line2 = ''
  if (hasNearPlace && input.nearestPlaceName) {
    line2 = input.nearestPlaceName
  } else if (input.labelEnd) {
    line2 = `Toward ${input.labelEnd}`
  } else if (input.labelStart) {
    line2 = input.labelStart
  }

  return {
    numeral,
    subLabel,
    bandColors,
    line1,
    line2,
  }
}
