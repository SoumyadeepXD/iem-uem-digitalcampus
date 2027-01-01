import type { HTMLAttributes, ReactNode } from 'react'

interface PlateProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'dark' | 'light'
  children: ReactNode
}

export function Plate({ variant = 'dark', className = '', children, ...rest }: PlateProps) {
  const surface =
    variant === 'light'
      ? 'bg-[#EEF1F3] text-[#26323C] border border-[rgba(38,50,60,0.2)]'
      : 'ct-ceramic text-[#EEF1F3]'

  return (
    <div
      className={`rounded-[18px] ${surface} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}
