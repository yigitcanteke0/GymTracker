'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { WeightUnit } from '@/types'
import {
  estimated1RM,
  inUnit,
  nf,
  type SetRow,
  type TrainingData,
} from '@/lib/training'
import { formatShortDate, cn } from '@/lib/utils'
import { LineChart, Segmented } from '@/components/desktop/charts'

type Metric = 'e1rm' | 'top' | 'volume'
const METRICS = [
  ['e1rm', 'Tahmini 1 tekrar'],
  ['top', 'En ağır set'],
  ['volume', 'Hacim'],
] as const

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Istanbul',
  }).format(new Date(iso))

interface Session {
  id: string
  date: string
  name: string
  sets: SetRow[]
  e1rm: number | null
  top: number
  volume: number
}

export function ProgressClient({ data }: { data: TrainingData }) {
  const [query, setQuery] = useState('')
  const [metric, setMetric] = useState<Metric>('e1rm')

  // Yapılmış hareketler, en son yapılandan eskiye
  const list = useMemo(() => {
    const order = new Map(data.workouts.map((w, i) => [w.id, i]))
    const best = new Map<string, number>()
    const count = new Map<string, number>()
    for (const s of data.sets) {
      const i = order.get(s.workout_id)!
      best.set(s.exercise_id, Math.min(best.get(s.exercise_id) ?? Infinity, i))
      count.set(s.exercise_id, (count.get(s.exercise_id) ?? 0) + 1)
    }
    return data.exercises
      .filter(e => best.has(e.id))
      .map(e => ({ ...e, last: data.workouts[best.get(e.id)!].started_at, count: count.get(e.id)! }))
      .sort((a, b) => best.get(a.id)! - best.get(b.id)! || a.name.localeCompare(b.name))
  }, [data])

  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('e')
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL yalnızca istemcide okunur
    if (id) setSelected(id)
  }, [])
  const exercise = list.find(e => e.id === selected) ?? list[0] ?? null
  const unit: WeightUnit = exercise?.weight_unit ?? 'kg'

  const sessions = useMemo<Session[]>(() => {
    if (!exercise) return []
    return [...data.workouts].reverse().flatMap(w => {
      const sets = data.sets.filter(s => s.workout_id === w.id && s.exercise_id === exercise.id)
      if (sets.length === 0) return []
      const est = sets.map(s => estimated1RM(s, unit)).filter((n): n is number => n !== null)
      return [
        {
          id: w.id,
          date: w.started_at,
          name: w.name || 'Antrenman',
          sets,
          e1rm: est.length ? Math.max(...est) : null,
          top: Math.max(...sets.map(s => inUnit(s, unit))),
          volume: sets.reduce((a, s) => a + inUnit(s, unit) * (s.reps ?? 0), 0),
        },
      ]
    })
  }, [data, exercise, unit])

  if (!exercise) {
    return (
      <div className="px-7 py-6">
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Gelişim</h1>
        <p className="mt-2 text-[14.5px] text-fg-tertiary">
          Bir antrenman bitirdiğinde her hareketin gelişimi burada görünür.
        </p>
      </div>
    )
  }

  const points = sessions
    .filter(s => s[metric] !== null)
    .map(s => ({
      label: formatShortDate(s.date),
      value: s[metric]!,
      detail: s.sets.map(x => `${nf(x.weight_kg, 2)}×${x.reps ?? 0}`).join(', '),
    }))
  const bestE1rm = Math.max(0, ...sessions.map(s => s.e1rm ?? 0))
  const top = Math.max(...sessions.map(s => s.top))
  const heaviest = sessions
    .flatMap(s => s.sets)
    .filter(s => inUnit(s, unit) === top)
    .sort((a, b) => (b.reps ?? 0) - (a.reps ?? 0))[0]
  const shown = list.filter(e => e.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <div className="px-4 lg:px-7 py-6 pb-32 lg:pb-6 flex flex-col lg:flex-row gap-6">
      <div className="lg:w-[270px] shrink-0 lg:sticky lg:top-6 lg:self-start lg:max-h-[calc(100vh-3rem)] flex flex-col gap-3">
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Gelişim</h1>
        <div className="h-10 px-3 rounded-[11px] bg-surface-3 flex items-center gap-2 shrink-0">
          <Search size={15} className="text-fg-tertiary" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Hareket ara"
            aria-label="Hareket ara"
            className="flex-1 min-w-0 bg-transparent lg:!text-[14px] outline-none placeholder:text-fg-tertiary"
          />
        </div>
        <div className="max-h-[220px] lg:max-h-none overflow-y-auto flex flex-col gap-0.5">
          {shown.map(e => {
            const on = e.id === exercise.id
            return (
              <button
                key={e.id}
                onClick={() => setSelected(e.id)}
                aria-pressed={on}
                className={cn(
                  'px-3 py-2 rounded-[11px] text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent-400',
                  on ? 'bg-accent-600' : 'hover:bg-surface-3'
                )}
              >
                <span className="block text-[14px] font-semibold">{e.name}</span>
                <span className={cn('block text-[12.5px] tnum', on ? 'text-white/80' : 'text-fg-tertiary')}>
                  {e.count} set, son {formatShortDate(e.last)}
                </span>
              </button>
            )
          })}
          {shown.length === 0 && (
            <p className="px-3 py-2 text-[13.5px] text-fg-tertiary">Eşleşen hareket yok.</p>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-5">
        <div>
          <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{exercise.name}</h2>
          <p className="text-[14.5px] text-fg-tertiary tnum">
            {heaviest && top > 0
              ? `En ağır set ${nf(top, 2)} ${unit} × ${heaviest.reps ?? 0}. `
              : 'Ağırlık girilmemiş. '}
            {bestE1rm > 0 && `Tahmini tek tekrar maksimumu ${nf(bestE1rm, 0)} ${unit}. `}
            {sessions.length} antrenmanda yapıldı.
          </p>
        </div>

        <section className="rounded-[18px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)] p-5">
          <div className="mb-4 max-w-full overflow-x-auto">
            <Segmented value={metric} options={METRICS} onChange={setMetric} label="Ölçü" />
          </div>
          {points.length > 0 ? (
            <LineChart
              title={`${exercise.name}, antrenman başına ${METRICS.find(m => m[0] === metric)![1]}`}
              points={points}
              unit={unit}
            />
          ) : (
            <p className="h-[180px] flex items-center justify-center text-[14px] text-fg-tertiary">
              Tahmin için ağırlık girilmiş, en çok 15 tekrarlık bir set gerekiyor.
            </p>
          )}
          {metric === 'e1rm' && points.length > 0 && (
            <p className="mt-3 text-[13px] text-fg-tertiary">
              Ağırlık, tekrar ve RIR’dan Epley formülüyle hesaplanır; yön göstermek içindir.
            </p>
          )}
        </section>

        <section className="rounded-[18px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)] p-5 overflow-x-auto">
          <table className="w-full text-[14px] tnum">
            <thead>
              <tr className="text-left text-[13px] text-fg-tertiary">
                <th className="font-medium pb-2">Tarih</th>
                <th className="font-medium pb-2">Antrenman</th>
                <th className="font-medium pb-2">Setler</th>
                <th className="font-medium pb-2 text-right">Tahmini 1 tekrar</th>
                <th className="font-medium pb-2 text-right">Hacim</th>
              </tr>
            </thead>
            <tbody>
              {[...sessions].reverse().map(s => (
                <tr key={s.id} className="border-t border-border align-top">
                  <td className="py-2.5 pr-4 whitespace-nowrap">{longDate(s.date)}</td>
                  <td className="py-2.5 pr-4 text-fg-secondary">{s.name}</td>
                  <td className="py-2.5 pr-4">
                    <span className="flex flex-wrap gap-x-4 gap-y-1">
                      {s.sets.map(x => (
                        <span key={x.id} className="whitespace-nowrap">
                          {nf(x.weight_kg, 2)} {x.weight_unit} × {x.reps ?? 0}
                          {x.rir !== null && (
                            <span className="text-fg-tertiary"> RIR {x.rir}</span>
                          )}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="py-2.5 text-right text-fg-secondary whitespace-nowrap">
                    {s.e1rm ? `${nf(s.e1rm, 0)} ${unit}` : '–'}
                  </td>
                  <td className="py-2.5 pl-4 text-right text-fg-secondary whitespace-nowrap">
                    {nf(s.volume, 0)} {unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}
