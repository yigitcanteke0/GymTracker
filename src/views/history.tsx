import type { Workout } from '@/types'
import type { TrainingData } from '@/lib/training'
import { istanbulWeekStart } from '@/lib/program'
import { WorkoutRows } from '@/components/workout/workout-rows'

export function setCountsOf(data: TrainingData) {
  const counts: Record<string, number> = {}
  for (const s of data.sets) counts[s.workout_id] = (counts[s.workout_id] ?? 0) + 1
  return counts
}

export function HistoryMobile({ data }: { data: TrainingData }) {
  const countMap = setCountsOf(data)
  // Yalnızca ısınma girilmiş antrenmanlar listelenmez
  const workouts = data.workouts.filter(w => countMap[w.id])

  // Son iki hafta ayrı, öncesi aylara göre
  const weekStart = istanbulWeekStart()
  const month = new Intl.DateTimeFormat('tr-TR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Istanbul',
  })
  const groups: { label: string; items: Workout[] }[] = []
  for (const w of workouts) {
    const t = new Date(w.started_at).getTime()
    const label =
      t >= weekStart
        ? 'Bu hafta'
        : t >= weekStart - 7 * 86400_000
          ? 'Geçen hafta'
          : month.format(t)
    const last = groups[groups.length - 1]
    if (last?.label === label) last.items.push(w)
    else groups.push({ label, items: [w] })
  }

  return (
    <div className="px-4 pb-32 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
      <h1 className="px-1 text-[26px] font-semibold tracking-[-0.02em]">Geçmiş</h1>
      {groups.length === 0 ? (
        <p className="px-1 mt-2 text-[14.5px] text-fg-tertiary">
          Bitirdiğin antrenmanlar burada görünür.
        </p>
      ) : (
        groups.map(g => (
          <section key={g.label} className="mt-5">
            <h2 className="px-1 mb-2 text-[14px] text-fg-tertiary">{g.label}</h2>
            <WorkoutRows workouts={g.items} setCounts={countMap} />
          </section>
        ))
      )}
    </div>
  )
}
