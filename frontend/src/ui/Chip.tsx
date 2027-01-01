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
      className={`ct-display ct-focus-ring ct-target inline-flex items-center gap-2 px-4 rounded-full text-[14px] font-medium transition-colors cursor-pointer ${
        active
          ? 'bg-[#EEF1F3] text-[#26323C] border border-[#8DB7AE]'
          : 'ct-ceramic ct-ceramic-interactive text-[#EEF1F3]'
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
