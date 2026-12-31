import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'

interface SheetProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  testId?: string
}

export function Sheet({ open, title, onClose, children, testId }: SheetProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={title}
      data-testid={testId}
      className="fixed inset-x-0 bottom-0 z-[700] max-h-[82vh] rounded-t-[14px] border-t border-x border-[rgba(246,247,244,0.16)] bg-[#1D2A36] text-[#F6F7F4] ct-sign-edge flex flex-col transition-transform duration-200 lg:inset-x-auto lg:top-16 lg:right-4 lg:bottom-4 lg:w-[360px] lg:max-h-none lg:rounded-[10px] lg:border"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[rgba(246,247,244,0.16)] shrink-0">
        <h2 className="ct-display text-[20px] font-semibold leading-tight text-[#F6F7F4] truncate">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="ct-focus-ring min-h-[48px] min-w-[48px] -mr-2 flex items-center justify-center rounded-[12px] text-[#A9B6C2] hover:text-[#F6F7F4] hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">{children}</div>
    </div>
  )
}
