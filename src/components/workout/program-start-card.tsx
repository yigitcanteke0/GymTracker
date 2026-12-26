'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, ChevronRight, Play } from 'lucide-react'
import type { ProgramDay } from '@/types'
import { WEEKDAYS, WEEKDAYS_SHORT, formatTarget } from '@/lib/program'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface ProgramStartCardProps {
  days: ProgramDay[]
  initialDayId: string
  weekday: number
  /** Bu hafta yapılan program günleri. */
  doneIds: string[]
}

/** Ana sayfa: bugünün program günü, içeriği ve tek dokunuşla başlatma. */
export function ProgramStartCard({
  days,
  initialDayId,
  weekday,
  doneIds,
}: ProgramStartCardProps) {
  const [dayId, setDayId] = useState(initialDayId)
  const day = days.find(d => d.id === dayId) ?? days[0]
  const isToday = day.weekday === weekday

  return (
    <Card padding={14} className="flex flex-col gap-3">
      <div className="flex gap-1.5">
        {days.map(d => {
          const on = d.id === day.id
          const done = doneIds.includes(d.id)
          return (
            <button
              key={d.id}
              onClick={() => setDayId(d.id)}
              aria-pressed={on}
              aria-label={`${d.name}${done ? ', bu hafta yapıldı' : ''}`}
              className={cn(
                'relative flex-1 min-w-0 h-11 rounded-[12px] text-[12.5px] font-semibold transition-colors',
                on
                  ? 'bg-fg text-bg'
                  : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_0.5px_var(--color-border)]'
              )}
            >
              <span className="block truncate px-1">
                {d.weekday !== null ? WEEKDAYS_SHORT[d.weekday] : d.name}
              </span>
              {done && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-success text-white flex items-center justify-center">
                  <Check size={10} strokeWidth={3.5} />
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="px-0.5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[19px] font-semibold text-fg tracking-[-0.015em]">{day.name}</h2>
          <Link href="/program" className="shrink-0 text-[12.5px] font-semibold text-accent-300 py-2">
            Programı düzenle
          </Link>
        </div>
        <p className="text-[12.5px] text-fg-tertiary">
          {isToday ? 'Bugün' : day.weekday !== null ? WEEKDAYS[day.weekday] : 'Sıradaki'}
          {` · ${day.exercises.length} hareket`}
        </p>
      </div>

      {day.exercises.length > 0 && (
        <Link
          href={`/workout/active?day=${day.id}`}
          className="h-[56px] rounded-[16px] flex items-center justify-center gap-2.5 bg-[linear-gradient(180deg,var(--color-accent-500),var(--color-accent-700))] text-white text-[16px] font-semibold tracking-[-0.01em] shadow-[inset_0_1px_0_rgb(255_255_255_/_0.18)] transition-transform active:scale-[0.99]"
        >
          <Play size={17} fill="currentColor" /> {day.name} başlat
        </Link>
      )}
      <ul className="px-0.5 flex flex-col">
        {day.exercises.map(e => (
          <li key={e.id} className="flex items-baseline justify-between gap-3 py-[3px] text-[13.5px]">
            <span className="text-fg-secondary truncate">{e.name}</span>
            <span className="text-fg-tertiary text-[12.5px] tnum shrink-0">
              {formatTarget(e)}
            </span>
          </li>
        ))}
      </ul>
      <Link
        href="/workout/active"
        className="h-9 flex items-center justify-center gap-1 text-[13px] font-semibold text-fg-tertiary"
      >
        Programsız antrenman <ChevronRight size={13} />
      </Link>
    </Card>
  )
}
