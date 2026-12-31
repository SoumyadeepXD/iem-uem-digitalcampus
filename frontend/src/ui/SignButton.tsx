import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface SignButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'dark' | 'light' | 'teal' | 'danger'
  children: ReactNode
}

export function SignButton({
  variant = 'dark',
  className = '',
  children,
  ...rest
}: SignButtonProps) {
  const styles =
    variant === 'light'
      ? 'bg-[#F6F7F4] text-[#1D2A36] border-[rgba(29,42,54,0.22)] hover:bg-white'
      : variant === 'teal'
        ? 'bg-[#0FA38F] text-[#1D2A36] border-[#0FA38F] font-semibold hover:brightness-105'
        : variant === 'danger'
          ? 'bg-[#D64545] text-[#F6F7F4] border-[#D64545] hover:brightness-105'
          : 'bg-[#1D2A36] text-[#F6F7F4] border-[rgba(246,247,244,0.16)] hover:bg-[#253646]'

  return (
    <button
      type="button"
      className={`ct-display ct-focus-ring inline-flex items-center justify-center gap-2 min-h-[48px] min-w-[48px] px-4 rounded-[12px] border ct-sign-edge text-[14px] font-semibold transition-transform active:translate-y-[1px] disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${styles} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
