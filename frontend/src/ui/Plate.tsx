import type { HTMLAttributes, ReactNode } from 'react'

interface PlateProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'dark' | 'light'
  children: ReactNode
}

export function Plate({ variant = 'dark', className = '', children, ...rest }: PlateProps) {
  const surface =
    variant === 'light'
      ? 'bg-[#F6F7F4] text-[#1D2A36] border-[rgba(29,42,54,0.2)]'
      : 'bg-[#1D2A36] text-[#F6F7F4] border-[rgba(246,247,244,0.16)]'

  return (
    <div
      className={`rounded-[10px] border ct-sign-edge ${surface} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}
