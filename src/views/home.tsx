import { Play } from 'lucide-react'
import { Link } from '@/lib/nav'
import { useData } from '@/lib/store'
import { activeWorkoutOf, programsOf, trainingOf } from '@/lib/store/select'
import { cycleState } from '@/lib/program'
import { weeklyBuckets } from '@/lib/training'
import { ActiveWorkoutBanner } from '@/components/workout/active-workout-banner'
import { ProgramStartCard } from '@/components/workout/program-start-card'
import { WorkoutRows } from '@/components/workout/workout-rows'
import { DesktopDashboard } from '@/components/desktop/dashboard'
import { setCountsOf } from './history'

export function HomeView({ desktop }: { desktop: boolean }) {
  const data = useData()
  const training = trainingOf(data)
  const active = activeWorkoutOf(data)
  const program = programsOf(data).find(p => p.is_active) ?? null
  const cycle = cycleState(
    program?.days ?? [],
    training.workouts.flatMap(w => w.program_day_id ?? []).slice(0, 60).reverse()
  )
  const firstName = String(
    data.meta.first_name || String(data.meta.full_name ?? '').split(' ')[0]
  ).trim()
  const helloText = firstName ? `Selam, ${firstName}.` : 'Selam.'
  // eslint-disable-next-line react-hooks/purity -- hafta sınırı için yeterli, her çizimde güncel
  const now = Date.now()

  if (desktop) {
    return (
      <DesktopDashboard
        hello={helloText}
        now={now}
        data={training}
        program={program}
        cycle={cycle}
        active={active}
      />
    )
  }

  const week = weeklyBuckets(training, 1, now)[0]
  const countMap = setCountsOf(training)
  const recentWorkouts = training.workouts.filter(w => countMap[w.id]).slice(0, 3)

  return (
    <div className="px-4 pb-32 flex flex-col gap-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)]">
      <header className="px-1 pt-2">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{helloText}</h1>
        <p className="text-[14.5px] text-fg-tertiary tnum">
          {week.workouts === 0
            ? 'Bu hafta henüz antrenman yok.'
            : `Bu hafta ${week.workouts} antrenman, ${week.tons.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ton.`}
        </p>
      </header>

      {/* Aktif antrenman banner VEYA primary CTA */}
      {active ? (
        <ActiveWorkoutBanner
          workoutName={active.name}
          startedAt={active.started_at}
          setCount={data.sets.filter(s => s.workout_id === active.id && s.set_type !== 'warmup').length}
        />
      ) : program && cycle.nextId ? (
        <ProgramStartCard
          days={program.days}
          nextDayId={cycle.nextId}
          doneIds={cycle.doneIds}
        />
      ) : (
        <Link
          href="/workout/active"
          className="h-[60px] rounded-[16px] flex items-center justify-center gap-2 bg-accent-600 text-white text-[17px] font-semibold tracking-[-0.01em] transition-transform active:scale-[0.99]"
        >
          <Play size={17} fill="currentColor" /> Antrenman başlat
        </Link>
      )}

      <section>
        <div className="px-1 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Son antrenmanlar</h2>
          <Link href="/history" className="py-2.5 text-[14px] font-medium text-accent-300">
            Tümü
          </Link>
        </div>
        {recentWorkouts.length === 0 ? (
          <p className="px-1 py-2 text-[14.5px] text-fg-tertiary">
            Bitirdiğin antrenmanlar burada görünür.
          </p>
        ) : (
          <WorkoutRows workouts={recentWorkouts} setCounts={countMap} />
        )}
      </section>
    </div>
  )
}
