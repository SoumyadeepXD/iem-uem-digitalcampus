import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
  bandColor?: string
  children: ReactNode
}

export function Chip({
  active = false,
  bandColor,
  className = '',
  children,
  ...rest
}: ChipProps) {
  return (
    <button
      type="button"
      className={`ct-display ct-focus-ring inline-flex items-center gap-2 min-h-[48px] px-4 rounded-full border ct-sign-edge text-[14px] font-semibold transition-colors cursor-pointer ${
        active
          ? 'bg-[#F6F7F4] text-[#1D2A36] border-[#0FA38F]'
          : 'bg-[#1D2A36] text-[#F6F7F4] border-[rgba(246,247,244,0.16)] hover:bg-[#253646]'
      } ${className}`}
      {...rest}
    >
      {bandColor && (
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/25"
          style={{ backgroundColor: bandColor }}
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  )
}
