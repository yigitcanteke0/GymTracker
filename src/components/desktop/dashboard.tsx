import { Link } from '@/lib/nav'
import { Check, Play } from 'lucide-react'
import type { Program, ProgramDay } from '@/types'
import { estimateMinutes, formatReps, formatTarget } from '@/lib/program'
import { nf, setVolume, weeklyBuckets, type TrainingData } from '@/lib/training'
import { formatMinutes, formatShortDate, cn } from '@/lib/utils'
import { WeeklyChart } from './weekly-chart'

const panel = 'rounded-[18px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)] p-5'

interface DashboardProps {
  hello: string
  now: number
  data: TrainingData
  program: Program | null
  cycle: { nextId: string | null; doneIds: string[] }
  active: { name: string | null } | null
}

/** Geniş ekran ana sayfası. */
export function DesktopDashboard({
  hello,
  now,
  data,
  program,
  cycle,
  active,
}: DashboardProps) {
  const weeks = weeklyBuckets(data, 12, now)
  const thisWeek = weeks[weeks.length - 1]
  const planned = program?.days.reduce(
    (a, d) => a + d.exercises.reduce((b, e) => b + e.sets, 0),
    0
  )

  const groupOf = new Map(data.exercises.map(e => [e.id, e.muscle_group_id]))
  const weekIds = new Set(
    data.workouts.filter(w => new Date(w.started_at).getTime() >= thisWeek.start).map(w => w.id)
  )
  const muscles = data.muscleGroups
    .map(m => ({
      name: m.name,
      done: data.sets.filter(
        s => weekIds.has(s.workout_id) && groupOf.get(s.exercise_id) === m.id
      ).length,
      plan:
        program?.days.reduce(
          (a, d) =>
            a +
            d.exercises.reduce(
              (b, e) => (groupOf.get(e.exercise_id) === m.id ? b + e.sets : b),
              0
            ),
          0
        ) ?? 0,
    }))
    .filter(m => m.done > 0 || m.plan > 0)
    .sort((a, b) => b.plan - a.plan || b.done - a.done)
  const maxMuscle = Math.max(1, ...muscles.map(m => Math.max(m.done, m.plan)))

  const recent = data.workouts.slice(0, 8).map(w => {
    const sets = data.sets.filter(s => s.workout_id === w.id)
    return {
      ...w,
      sets: sets.length,
      moves: new Set(sets.map(s => s.exercise_id)).size,
      tons: sets.reduce((a, s) => a + setVolume(s), 0) / 1000,
    }
  })

  return (
    <div className="px-7 py-6 flex flex-col gap-5 max-w-[1500px] mx-auto">
      <header className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{hello}</h1>
          <p className="text-[14.5px] text-fg-tertiary tnum">
            Bu hafta {thisWeek.workouts} antrenman, {thisWeek.sets} set, {nf(thisWeek.tons)} ton.
          </p>
        </div>
        <Link
          href="/workout/active"
          className="h-10 px-4 rounded-[12px] bg-surface-2 shadow-[inset_0_0_0_0.5px_var(--color-border)] text-[13.5px] font-semibold inline-flex items-center gap-2 hover:bg-surface-3 transition-colors"
        >
          <Play size={14} />
          {active ? `${active.name || 'Antrenman'} devam ediyor` : 'Programsız antrenman'}
        </Link>
      </header>

      {program ? (
        <section
          aria-label="Program sırası"
          className="grid gap-2.5 grid-cols-[repeat(auto-fit,minmax(158px,1fr))]"
        >
          {program.days.map((d, i) => (
            <DayColumn
              key={d.id}
              day={d}
              order={i + 1}
              next={d.id === cycle.nextId}
              done={cycle.doneIds.includes(d.id)}
              canStart={!active}
            />
          ))}
        </section>
      ) : (
        <section className={cn(panel, 'flex items-center justify-between gap-6')}>
          <p className="text-[14.5px] text-fg-secondary">
            Aktif programın yok. Bir program eklersen günlerin burada sırayla görünür.
          </p>
          <Link
            href="/program"
            className="h-10 px-4 rounded-[12px] bg-accent-600 text-[13.5px] font-semibold inline-flex items-center shrink-0"
          >
            Program ekle
          </Link>
        </section>
      )}

      <div className="grid grid-cols-[1.7fr_1fr] gap-5">
        <section className={panel}>
          <WeeklyChart weeks={weeks} />
        </section>
        <section className={panel}>
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Kas grupları, bu hafta</h2>
          <p className="text-[13px] text-fg-tertiary mb-4">
            {planned ? 'Yapılan set / programın bir turundaki set' : 'Yapılan set'}
          </p>
          {muscles.length === 0 ? (
            <p className="text-[14px] text-fg-tertiary">Bu hafta henüz set yok.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {muscles.map(m => (
                <li key={m.name} className="grid grid-cols-[64px_1fr_52px] items-center gap-3 text-[13.5px]">
                  <span className="font-semibold text-fg-secondary">{m.name}</span>
                  <span className="relative h-3">
                    <span
                      className="absolute inset-y-0 left-0 rounded-[4px] bg-surface-3"
                      style={{ width: `${(m.plan / maxMuscle) * 100}%` }}
                    />
                    <span
                      className="absolute inset-y-0 left-0 rounded-[4px] bg-chart"
                      style={{ width: `${(m.done / maxMuscle) * 100}%` }}
                    />
                  </span>
                  <span className="text-right tnum">
                    <span className="font-semibold">{m.done}</span>
                    {m.plan > 0 && <span className="text-fg-tertiary">/{m.plan}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={panel}>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Son antrenmanlar</h2>
          <Link href="/history" className="text-[13.5px] font-semibold text-accent-300 hover:text-fg">
            Tüm geçmiş
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-[14px] text-fg-tertiary">Henüz antrenman yok.</p>
        ) : (
          <table className="w-full text-[14px] tnum">
            <thead>
              <tr className="text-left text-[13px] text-fg-tertiary">
                <th className="font-medium pb-2">Antrenman</th>
                <th className="font-medium pb-2">Tarih</th>
                <th className="font-medium pb-2 text-right">Süre</th>
                <th className="font-medium pb-2 text-right">Hareket</th>
                <th className="font-medium pb-2 text-right">Set</th>
                <th className="font-medium pb-2 text-right">Hacim</th>
              </tr>
            </thead>
            <tbody>
              {recent.map(w => (
                <tr key={w.id} className="border-t border-border hover:bg-surface-dim">
                  <td className="py-2.5 font-semibold">
                    <Link href={`/history?w=${w.id}`} className="hover:text-accent-300">
                      {w.name || 'Antrenman'}
                    </Link>
                  </td>
                  <td className="text-fg-secondary">{formatShortDate(w.started_at)}</td>
                  <td className="text-right text-fg-secondary">
                    {formatMinutes(w.started_at, w.finished_at)}
                  </td>
                  <td className="text-right text-fg-secondary">{w.moves}</td>
                  <td className="text-right text-fg-secondary">{w.sets}</td>
                  <td className="text-right text-fg-secondary">{nf(w.tons)} t</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

function DayColumn({
  day,
  order,
  next,
  done,
  canStart,
}: {
  day: ProgramDay
  order: number
  next: boolean
  done: boolean
  canStart: boolean
}) {
  const startable = canStart && day.exercises.length > 0
  return (
    <div
      className={cn(
        'rounded-[16px] p-3.5 flex flex-col min-h-[236px]',
        next ? 'bg-accent-600' : 'bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)]'
      )}
    >
      <p className={cn('text-[13px]', next ? 'text-white/80' : 'text-fg-tertiary')}>
        {next ? 'Sıradaki' : `${order}. gün`}
      </p>
      <h2 className="mt-0.5 text-[16px] font-semibold tracking-[-0.01em] flex items-center gap-1.5">
        <span className="min-w-0">{day.name}</span>
        {done && (
          <span className="w-[18px] h-[18px] shrink-0 rounded-full bg-success flex items-center justify-center">
            <Check size={11} strokeWidth={3.5} aria-label="Bu turda yapıldı" />
          </span>
        )}
      </h2>
      <ul className="mt-2 mb-3 flex flex-col gap-1.5">
        {day.exercises.map(e => (
          <li key={e.id} className="text-[12.5px] leading-snug" title={formatTarget(e)}>
            <span className={next ? 'text-white' : 'text-fg-secondary'}>{e.name}</span>{' '}
            <span className={cn('tnum whitespace-nowrap', next ? 'text-white/75' : 'text-fg-tertiary')}>
              {e.sets}×{formatReps(e)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex items-center justify-between gap-2 min-h-9">
        <span className={cn('text-[12px] tnum', next ? 'text-white/75' : 'text-fg-tertiary')}>
          ~{estimateMinutes(day)} dk
        </span>
        {startable && (
          <Link
            href={`/workout/active?day=${day.id}`}
            className={cn(
              'h-9 px-3 rounded-[10px] text-[13px] font-semibold inline-flex items-center gap-1.5',
              next ? 'bg-white text-accent-700' : 'text-fg-tertiary hover:text-fg hover:bg-surface-3'
            )}
          >
            <Play size={12} fill="currentColor" /> Başlat
          </Link>
        )}
      </div>
    </div>
  )
}
