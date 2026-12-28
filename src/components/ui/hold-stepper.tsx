'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

interface HoldStepperProps {
  label: string
  value: number
  step: number
  max?: number
  integer?: boolean
  onChange: (v: number) => void
  /** Sayının yanındaki birim (metin ya da düğme). */
  unit?: React.ReactNode
}

/**
 * Tam genişlikte − değer + satırı. Düğmeye basılı tutmak hızla değiştirir,
 * sayıya dokunmak klavyeyi açar.
 */
export function HoldStepper({
  label,
  value,
  step,
  max = 999,
  integer,
  onChange,
  unit,
}: HoldStepperProps) {
  const latest = useRef({ value, onChange })
  useEffect(() => {
    latest.current = { value, onChange }
  })
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const repeated = useRef(false)

  const apply = (n: number) => {
    const v = Math.max(0, Math.min(max, integer ? Math.round(n) : Math.round(n * 100) / 100))
    if (v !== latest.current.value) latest.current.onChange(v)
  }
  const stop = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => stop, [])

  const button = (dir: 1 | -1) => (
    <button
      type="button"
      aria-label={`${label} ${dir === 1 ? 'artır' : 'azalt'}`}
      onPointerDown={() => {
        repeated.current = false
        const run = () => {
          repeated.current = true
          apply(latest.current.value + dir * step)
          timer.current = setTimeout(run, 110)
        }
        timer.current = setTimeout(run, 420)
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={e => e.preventDefault()}
      onClick={() => {
        stop()
        if (!repeated.current) apply(value + dir * step)
        repeated.current = false
      }}
      className="w-[72px] h-full shrink-0 text-[28px] font-medium leading-none text-fg select-none touch-manipulation [-webkit-touch-callout:none] active:bg-surface-3 transition-colors focus-visible:outline-2 focus-visible:outline-accent-400"
    >
      {dir === 1 ? '+' : '−'}
    </button>
  )

  const commit = () => {
    const n = parseFloat((draft ?? '').replace(',', '.'))
    if (Number.isFinite(n)) apply(n)
    setDraft(null)
  }

  return (
    <div className="h-[60px] rounded-[16px] bg-surface-2 shadow-[inset_0_0_0_0.5px_var(--color-border)] flex items-center overflow-hidden">
      {button(-1)}
      <div className="flex-1 min-w-0 flex items-baseline justify-center gap-1.5">
        {draft !== null ? (
          <input
            autoFocus
            type="text"
            inputMode={integer ? 'numeric' : 'decimal'}
            enterKeyHint="done"
            aria-label={label}
            value={draft}
            onFocus={e => e.currentTarget.select()}
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setDraft(null)
            }}
            className="w-[4.5ch] bg-transparent text-center !text-[30px] leading-none font-semibold tracking-[-0.02em] tnum outline-none"
          />
        ) : (
          <button
            type="button"
            aria-label={`${label}: ${value}, yazmak için dokun`}
            onClick={() => setDraft(String(value).replace('.', ','))}
            className="text-[30px] leading-[60px] font-semibold tracking-[-0.02em] tnum"
          >
            {String(value).replace('.', ',')}
          </button>
        )}
        <span className={cn('text-[14px] font-medium text-fg-tertiary')}>{unit}</span>
      </div>
      {button(1)}
    </div>
  )
}
