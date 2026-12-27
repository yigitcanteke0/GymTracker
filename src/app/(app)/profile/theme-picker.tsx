'use client'

import { useState, useSyncExternalStore } from 'react'
import { Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { THEMES, applyTheme, currentTheme, type ThemeId } from '@/lib/theme'
import { Eyebrow } from '@/components/ui/eyebrow'
import { cn } from '@/lib/utils'

function subscribe(onChange: () => void) {
  const mo = new MutationObserver(onChange)
  mo.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return () => mo.disconnect()
}

export function ThemePicker() {
  const theme = useSyncExternalStore<ThemeId>(subscribe, currentTheme, () => 'navy')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const pick = async (id: ThemeId) => {
    if (id === theme || saving) return
    const before = theme
    setError('')
    setSaving(true)
    applyTheme(id)
    const { error: err } = await createClient().auth.updateUser({ data: { theme: id } })
    if (err) {
      applyTheme(before)
      setError('Tema kaydedilemedi. Bağlantını kontrol edip tekrar dene.')
    }
    setSaving(false)
  }

  return (
    <section className="mt-8 space-y-1.5">
      <Eyebrow>Renk teması</Eyebrow>
      <div role="group" aria-label="Renk teması" className="grid grid-cols-2 gap-2.5">
        {THEMES.map(t => {
          const on = t.id === theme
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => pick(t.id)}
              aria-pressed={on}
              className={cn(
                'h-14 px-3.5 rounded-[14px] bg-surface-2 flex items-center gap-3 text-[14px] font-semibold transition-shadow focus-visible:outline-2 focus-visible:outline-accent-400',
                on
                  ? 'shadow-[inset_0_0_0_1.5px_var(--color-accent-400)]'
                  : 'text-fg-secondary shadow-[inset_0_0_0_0.5px_var(--color-border)]'
              )}
            >
              <span
                className="w-7 h-7 rounded-full flex items-center justify-center text-white"
                style={{ background: t.swatch }}
              >
                {on && <Check size={14} strokeWidth={3} />}
              </span>
              {t.label}
            </button>
          )
        })}
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-red-400">
          {error}
        </p>
      )}
    </section>
  )
}
