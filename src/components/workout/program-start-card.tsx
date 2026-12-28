'use client'

import { useState } from 'react'
import { Link } from '@/lib/nav'
import { Check, ChevronRight, Play } from 'lucide-react'
import type { ProgramDay } from '@/types'
import { formatTarget } from '@/lib/program'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface ProgramStartCardProps {
  days: ProgramDay[]
  /** Sıradaki gün; takvimden bağımsız. */
  nextDayId: string
  /** Bu turda yapılan günler. */
  doneIds: string[]
}

/** Ana sayfa: sıradaki program günü, içeriği ve tek dokunuşla başlatma. */
export function ProgramStartCard({ days, nextDayId, doneIds }: ProgramStartCardProps) {
  const [picked, setPicked] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const day = days.find(d => d.id === picked) ?? days.find(d => d.id === nextDayId) ?? days[0]

  return (
    <Card padding={14} className="flex flex-col gap-3">
      <div className="px-0.5">
        <p className="text-[13px] text-fg-tertiary">
          {day.id === nextDayId ? 'Sıradaki antrenman' : 'Seçtiğin antrenman'}
        </p>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[22px] font-semibold text-fg tracking-[-0.02em]">{day.name}</h2>
        </div>
      </div>

      {day.exercises.length > 0 && (
        <Link
          href={`/workout/active?day=${day.id}`}
          className="h-[60px] rounded-[16px] flex items-center justify-center gap-2.5 bg-accent-600 text-white text-[16px] font-semibold tracking-[-0.01em] shadow-[inset_0_1px_0_rgb(255_255_255_/_0.18)] transition-transform active:scale-[0.99]"
        >
          <Play size={17} fill="currentColor" /> {day.name} başlat
        </Link>
      )}

      <ul className="px-0.5 flex flex-col">
        {day.exercises.map(e => (
          <li key={e.id} className="flex items-baseline justify-between gap-3 py-[3px] text-[14.5px]">
            <span className="text-fg-secondary">{e.name}</span>
            <span className="text-fg-tertiary text-[13.5px] tnum shrink-0">{formatTarget(e)}</span>
          </li>
        ))}
      </ul>

      {open ? (
        <>
      <div>
        <div className="grid grid-cols-3 gap-1.5">
          {days.map(d => {
            const on = d.id === day.id
            const done = doneIds.includes(d.id)
            return (
              <button
                key={d.id}
                onClick={() => {
                  setPicked(d.id)
                  setOpen(false)
                }}
                aria-pressed={on}
                aria-label={`${d.name}${done ? ', bu turda yapıldı' : ''}`}
                className={cn(
                  'min-w-0 h-11 px-2 rounded-[12px] text-[12.5px] font-semibold flex items-center justify-center gap-1 transition-colors',
                  on
                    ? 'bg-fg text-bg'
                    : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_0.5px_var(--color-border)]'
                )}
              >
                {done && <Check size={13} strokeWidth={3} className="text-success shrink-0" />}
                <span className="truncate">{d.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      <Link
        href="/workout/active"
        className="h-10 flex items-center justify-center gap-1 text-[13px] font-semibold text-fg-tertiary"
      >
        Programsız antrenman <ChevronRight size={13} />
      </Link>
        </>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="h-10 -mb-1 text-[14px] font-medium text-fg-tertiary"
        >
          Başka bir gün yap
        </button>
      )}
    </Card>
  )
}
