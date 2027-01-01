import { buildFloorPlate, type FloorPlateInput } from './buildingColors'
import { Plate } from './Plate'

interface FloorPlateProps extends FloorPlateInput {
  className?: string
}

export function FloorPlate({ className = '', ...input }: FloorPlateProps) {
  const model = buildFloorPlate(input)
  const isSplit = model.bandColors.length === 2

  return (
    <Plate
      variant="dark"
      data-testid="floor-plate"
      className={`relative overflow-hidden flex items-stretch max-w-[320px] ${className}`}
    >
      {/* Left 6 px building tint band */}
      <div className="w-[6px] shrink-0 flex flex-col" aria-hidden="true">
        {isSplit ? (
          <>
            <span className="flex-1" style={{ backgroundColor: model.bandColors[0] }} />
            <span className="flex-1" style={{ backgroundColor: model.bandColors[1] }} />
          </>
        ) : (
          <span className="flex-1" style={{ backgroundColor: model.bandColors[0] }} />
        )}
      </div>

      {/* Floor numeral in Brass */}
      <div className="flex flex-col items-center justify-center px-3 py-2 border-r border-[var(--ct-hairline)] min-w-[68px]">
        <span className="ct-body ct-tabular font-bold leading-none text-[40px] sm:text-[52px] text-[#C9A96E]">
          {model.numeral}
        </span>
        <span className="ct-body text-[12px] text-[#C9D1D8] leading-tight mt-0.5">
          {model.subLabel}
        </span>
      </div>

      {/* Building & wing / nearest place */}
      <div className="flex flex-col justify-center px-3 py-2 min-w-0">
        <div className="ct-display font-normal text-[16px] leading-tight text-[#EEF1F3] truncate">
          {model.line1}
        </div>
        {model.line2 && (
          <div className="ct-body text-[14px] leading-snug text-[#C9D1D8] truncate mt-0.5">
            {model.line2}
          </div>
        )}
      </div>
    </Plate>
  )
}
