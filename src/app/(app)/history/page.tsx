import { createClient } from '@/lib/supabase/server'
import { tryWithFallback } from '@/lib/safe-query'
import { isDesktopRequest } from '@/lib/is-desktop'
import { fetchTraining } from '@/lib/training'
import { HistoryDesktop } from './history-desktop'
import { WorkoutRows } from '@/components/workout/workout-rows'
import { istanbulWeekStart } from '@/lib/program'

export const dynamic = 'force-dynamic'

export default async function HistoryPage() {
  const supabase = await createClient()

  const training = (await isDesktopRequest()) ? await fetchTraining(supabase) : null

  const { data: rawWorkouts } = await supabase
    .from('workouts')
    .select('*')
    .not('finished_at', 'is', null)
    .order('started_at', { ascending: false })

  const workoutIds = rawWorkouts?.map(w => w.id) ?? []
  // weight_unit kolonu yoksa (migration henüz çalıştırılmamış), fallback
  // sürümü kolonsuz çeker — sayfa boş gözükmek yerine sayılarla dolu döner.
  const setRows =
    workoutIds.length > 0
      ? await tryWithFallback<{
          workout_id: string
          weight_kg: number
          weight_unit?: 'kg' | 'lbs'
          reps: number | null
        }>(
          () =>
            supabase
              .from('workout_sets')
              .select('workout_id, weight_kg, weight_unit, reps')
              .neq('set_type', 'warmup')
              .in('workout_id', workoutIds),
          () =>
            supabase
              .from('workout_sets')
              .select('workout_id, weight_kg, reps')
              .neq('set_type', 'warmup')
              .in('workout_id', workoutIds)
        )
      : null

  const countMap = (setRows ?? []).reduce<Record<string, number>>((acc, s) => {
    acc[s.workout_id] = (acc[s.workout_id] ?? 0) + 1
    return acc
  }, {})

  // 0 setli antrenmanları gizle
  const workouts = (rawWorkouts ?? []).filter(w => (countMap[w.id] ?? 0) > 0)

  // Son iki hafta ayrı, öncesi aylara göre
  const weekStart = istanbulWeekStart()
  const month = new Intl.DateTimeFormat('tr-TR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Istanbul',
  })
  const groups: { label: string; items: typeof workouts }[] = []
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
    <>
    {training && <HistoryDesktop data={training} />}
    <div className={`${training ? 'lg:hidden' : ''} px-4 pb-32 pt-[calc(env(safe-area-inset-top,0px)+1rem)]`}>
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
    </>
  )
}
