'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface SheetProps {
  title: string
  onClose: () => void
  children: React.ReactNode
  /** Masaüstünde karşılığı ayrı bir panelde olan içerik. */
  mobileOnly?: boolean
}

/** Alttan açılan panel. Yalnızca etkileşim sonrası render edilir. */
export function Sheet({ title, onClose, children, mobileOnly }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div
      className={`fixed inset-0 z-[60] flex items-end lg:items-center ${mobileOnly ? 'lg:hidden' : ''}`}
    >
      <div onClick={onClose} className="absolute inset-0 bg-black/60 animate-fade-in" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-lg mx-auto max-h-[88dvh] overflow-y-auto rounded-t-[22px] lg:rounded-[22px] bg-surface-elevated animate-slide-up"
      >
        <div className="sticky top-0 z-10 bg-surface-elevated flex items-center gap-3 px-4 pt-4 pb-3">
          <h2 className="flex-1 min-w-0 text-fg font-semibold text-[17px] tracking-[-0.01em]">
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label="Kapat"
            className="w-10 h-10 rounded-xl bg-surface-3 text-fg-secondary flex items-center justify-center shrink-0"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] flex flex-col gap-4">
          {children}
        </div>
      </div>
    </div>,
    document.body
  )
}
