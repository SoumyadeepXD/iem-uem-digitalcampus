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
      ? 'bg-[#EEF1F3] text-[#26323C] border border-[rgba(38,50,60,0.22)] hover:brightness-95'
      : variant === 'teal'
        ? 'bg-[#8DB7AE] text-[#26323C] border border-[#8DB7AE] font-semibold hover:brightness-105'
        : variant === 'danger'
          ? 'bg-[#D97777] text-[#26323C] border border-[#D97777] hover:brightness-105'
          : 'ct-ceramic ct-ceramic-interactive text-[#EEF1F3]'

  return (
    <button
      type="button"
      className={`ct-display ct-focus-ring ct-target inline-flex items-center justify-center gap-2 px-4 rounded-[14px] text-[14px] font-medium transition-all active:translate-y-[1px] disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${styles} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
