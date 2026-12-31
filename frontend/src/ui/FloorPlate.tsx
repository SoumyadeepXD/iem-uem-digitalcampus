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
      {/* Left 6 px building color band */}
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

      {/* Floor numeral */}
      <div className="flex flex-col items-center justify-center px-3 py-2 border-r border-[rgba(246,247,244,0.16)] min-w-[68px]">
        <span className="ct-display ct-tabular font-bold leading-none text-[40px] sm:text-[56px] text-[#F6F7F4]">
          {model.numeral}
        </span>
        <span className="ct-body text-[12px] text-[#A9B6C2] leading-tight mt-0.5">
          {model.subLabel}
        </span>
      </div>

      {/* Building & wing / nearest place */}
      <div className="flex flex-col justify-center px-3 py-2 min-w-0">
        <div className="ct-display font-semibold text-[16px] leading-tight text-[#F6F7F4] truncate">
          {model.line1}
        </div>
        {model.line2 && (
          <div className="ct-body text-[14px] leading-snug text-[#A9B6C2] truncate mt-0.5">
            {model.line2}
          </div>
        )}
      </div>
    </Plate>
  )
}
