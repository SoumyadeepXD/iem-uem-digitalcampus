import { Check, Copy, Navigation, Footprints } from 'lucide-react'
import { useState } from 'react'
import type { LevelOut, PlaceOut } from '../api/client'
import { buildingBandColors, formatBuildingTitle, formatFloorNumeral } from '../ui/buildingColors'
import { Sheet } from '../ui/Sheet'
import { SignButton } from '../ui/SignButton'

interface PlaceSheetProps {
  place: PlaceOut | null
  levels: LevelOut[]
  onClose: () => void
  onWalkHere: (nodeId: string) => void
  onDirections: (place: PlaceOut) => void
}

export function PlaceSheet({
  place,
  levels,
  onClose,
  onWalkHere,
  onDirections,
}: PlaceSheetProps) {
  const [copied, setCopied] = useState(false)

  if (!place) return null

  const lvl = levels.find((l) => l.id === place.level_id)
  const zone = lvl?.zone ?? place.building_id ?? ''
  const band = buildingBandColors(zone)[0]
  const buildingLabel = formatBuildingTitle(zone, lvl?.name)
  const fl = lvl ? formatFloorNumeral(lvl.floor, lvl.zone) : null

  const handleCopyLink = async () => {
    if (!place.node_id) return
    const url = `${window.location.origin}/v/${place.node_id}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <Sheet open={Boolean(place)} title={place.name} onClose={onClose} testId="place-sheet">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#26323C] border border-[rgba(238,241,243,0.2)] px-3 py-1 text-[13px] font-semibold text-[#EEF1F3]">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: band }}
              aria-hidden="true"
            />
            <span>{buildingLabel}</span>
          </span>
          {fl && (
            <span className="rounded-full bg-[#26323C] border border-[rgba(238,241,243,0.2)] px-3 py-1 text-[13px] text-[#C9D1D8]">
              {fl.numeral === 'Out' ? 'Outdoors' : `Floor ${fl.numeral}`}
            </span>
          )}
          {place.category && (
            <span className="rounded-full bg-[#26323C] border border-[rgba(238,241,243,0.2)] px-3 py-1 text-[13px] text-[#C9D1D8]">
              {place.category}
            </span>
          )}
        </div>

        {place.description && (
          <p className="ct-body text-[15px] leading-relaxed text-[#C9D1D8] max-w-[65ch]">
            {place.description}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <SignButton
            variant="light"
            disabled={!place.node_id}
            onClick={() => place.node_id && onWalkHere(place.node_id)}
          >
            <Footprints className="w-4 h-4" aria-hidden="true" />
            <span>Walk here</span>
          </SignButton>
          <SignButton variant="teal" onClick={() => onDirections(place)}>
            <Navigation className="w-4 h-4" aria-hidden="true" />
            <span>Directions</span>
          </SignButton>
        </div>

        <SignButton
          variant="dark"
          className="w-full"
          disabled={!place.node_id}
          onClick={handleCopyLink}
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 text-[#8DB7AE]" aria-hidden="true" />
              <span>Link copied</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>Copy link</span>
            </>
          )}
        </SignButton>
      </div>
    </Sheet>
  )
}
