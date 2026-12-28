import { createClient } from '@/lib/supabase/server'
import { setVolumeKg } from '@/lib/weight'
import { tryWithFallback } from '@/lib/safe-query'
import Link from 'next/link'
import { Dumbbell, Zap, LineChart, CloudOff, ArrowRight, Play } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Eyebrow } from '@/components/ui/eyebrow'
import { GlyphTile } from '@/components/glyphs/glyph'
import { getOrAutoCloseActiveWorkout } from '@/lib/active-workout'
import { ActiveWorkoutBanner } from '@/components/workout/active-workout-banner'
import { WorkoutRows } from '@/components/workout/workout-rows'
import { ProgramStartCard } from '@/components/workout/program-start-card'
import { cycleState, istanbulWeekStart } from '@/lib/program'
import type { Program } from '@/types'
import { isDesktopRequest } from '@/lib/is-desktop'
import { fetchTraining } from '@/lib/training'
import { DesktopDashboard } from '@/components/desktop/dashboard'

export const dynamic = 'force-dynamic'


export default async function DashboardPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return <UnauthedSplash />
  }

  // Tüm sorguları paralel başlat — geçiş süresini ~5x → ~2x'e indirir.
  // Hafta seti sorgusu weight_unit kolonuna referans verir; migration
  // çalıştırılmamışsa fallback ile kolonsuz sürümü dener.
  const weekStart = new Date(istanbulWeekStart()).toISOString()
  const desktop = await isDesktopRequest()
  const [activeWorkout, recentResult, weekSets, programResult, programLog, training] = await Promise.all([
    getOrAutoCloseActiveWorkout(supabase, user.id),
    supabase
      .from('workouts')
      .select('*')
      .not('finished_at', 'is', null)
      .order('started_at', { ascending: false })
      .limit(15),
    tryWithFallback<{
      weight_kg: number
      workout_id: string
      weight_unit?: 'kg' | 'lbs'
      reps: number | null
      workout: { started_at?: string; user_id?: string } | null
    }>(
      () =>
        supabase
          .from('workout_sets')
          .select('workout_id, weight_kg, weight_unit, reps, workout:workouts!inner(started_at, user_id)')
          .neq('set_type', 'warmup')
          .gte('workout.started_at', weekStart),
      () =>
        supabase
          .from('workout_sets')
          .select('workout_id, weight_kg, reps, workout:workouts!inner(started_at, user_id)')
          .neq('set_type', 'warmup')
          .gte('workout.started_at', weekStart)
    ),
    supabase.from('programs').select('*').eq('is_active', true).maybeSingle(),
    supabase
      .from('workouts')
      .select('program_day_id')
      .not('program_day_id', 'is', null)
      .not('finished_at', 'is', null)
      .order('started_at', { ascending: false })
      .limit(60),
    desktop ? fetchTraining(supabase) : null,
  ])

  const recentRaw = recentResult.data

  const program = programResult.data as Program | null
  const cycle = cycleState(
    program?.days ?? [],
    (programLog.data ?? []).map(w => w.program_day_id as string).reverse()
  )

  // Aktif set sayısı + recent set sayıları → tek istek olarak paralel batch
  const recentIds = recentRaw?.map(w => w.id) ?? []
  const idsToCount = activeWorkout
    ? [activeWorkout.id, ...recentIds]
    : recentIds

  const { data: setRows } = idsToCount.length > 0
    ? await supabase
        .from('workout_sets')
        .select('workout_id')
        .neq('set_type', 'warmup')
        .in('workout_id', idsToCount)
    : { data: null }

  const countMap = (setRows ?? []).reduce<Record<string, number>>((acc, s) => {
    acc[s.workout_id] = (acc[s.workout_id] ?? 0) + 1
    return acc
  }, {})

  const activeSetCount = activeWorkout ? countMap[activeWorkout.id] ?? 0 : 0
  const recentWorkouts = (recentRaw ?? [])
    .filter(w => (countMap[w.id] ?? 0) > 0)
    .slice(0, 3)

  const weekVolume = (weekSets ?? []).reduce(
    (acc, s) =>
      acc + setVolumeKg(Number(s.weight_kg), s.reps ?? 0, (s.weight_unit as 'kg' | 'lbs') ?? 'kg'),
    0
  )

  const weekWorkoutCount = new Set((weekSets ?? []).map(s => s.workout_id)).size

  const now = new Date()
  // İsim user_metadata'dan; yoksa email'in @ öncesi kısmı; yoksa null.
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const rawFirst =
    (typeof meta.first_name === 'string' && meta.first_name) ||
    (typeof meta.full_name === 'string' && meta.full_name.split(' ')[0]) ||
    null
  const firstName = rawFirst ? rawFirst.trim() : null
  const helloText = firstName ? `Selam, ${firstName}.` : 'Selam.'

  return (
    <>
    {training && (
      <div className="hidden lg:block">
        <DesktopDashboard
          hello={helloText}
          now={now.getTime()}
          data={training}
          program={program}
          cycle={cycle}
          active={activeWorkout}
        />
      </div>
    )}
    <div className={`${training ? 'lg:hidden' : ''} px-4 pb-32 flex flex-col gap-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)]`}>
      <header className="px-1 pt-2">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{helloText}</h1>
        <p className="text-[14.5px] text-fg-tertiary tnum">
          {weekWorkoutCount === 0
            ? 'Bu hafta henüz antrenman yok.'
            : `Bu hafta ${weekWorkoutCount} antrenman, ${(weekVolume / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ton.`}
        </p>
      </header>

      {/* Aktif antrenman banner VEYA primary CTA */}
      {activeWorkout ? (
        <ActiveWorkoutBanner
          workoutName={activeWorkout.name}
          startedAt={activeWorkout.started_at}
          setCount={activeSetCount}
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
          prefetch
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
    </>
  )
}

function UnauthedSplash() {
  return (
    <div className="min-h-screen bg-bg flex flex-col">
      {/* Hero radial gradient backdrop */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-[420px] pointer-events-none"
        style={{
          background:
            'radial-gradient(80% 60% at 50% 0%, color-mix(in srgb, var(--color-accent-600) 35%, transparent) 0%, transparent 70%)',
        }}
      />

      <div className="relative flex-1 flex flex-col px-5 pb-8 mx-auto w-full max-w-md pt-[calc(env(safe-area-inset-top,0px)+3.5rem)]">
        {/* Imprint */}
        <div className="flex items-center gap-2 mb-7 animate-fade-up">
          <div className="h-1 w-6 rounded-full bg-accent-500" />
          <Eyebrow tone="accent">Bir Yiğitcan Teke uygulaması</Eyebrow>
        </div>

        {/* Hero */}
        <div className="space-y-3 animate-fade-up">
          <div className="inline-flex items-center gap-2.5">
            <div className="h-11 w-11 rounded-[14px] bg-accent-600 flex items-center justify-center shadow-[inset_0_1px_0_rgb(255_255_255_/_0.18),0_6px_16px_-4px_var(--color-accent-950)]">
              <Dumbbell size={20} className="text-white" strokeWidth={2.4} />
            </div>
            <span className="text-fg font-semibold text-[20px] tracking-[-0.015em]">
              GymTracker
            </span>
          </div>
          <h1 className="text-fg font-semibold text-[40px] leading-[1.05] tracking-[-0.03em] pt-2">
            Antrenmanını
            <br />
            <span className="text-accent-300">kayıt et, gelişimini gör.</span>
          </h1>
          <p className="text-fg-tertiary text-[15px] leading-relaxed max-w-[34ch] pt-1">
            Set, tekrar, RIR ve ağırlığı — salonda tek elinle, terli parmakla,
            saniyeler içinde gir. Geçmiş, tek dokunuşla yanında.
          </p>
        </div>

        {/* Decorative glyph hero card */}
        <Card
          padding={0}
          className="relative overflow-hidden mt-8 animate-fade-up bg-[linear-gradient(135deg,var(--color-accent-950)_0%,var(--color-surface)_70%)]"
        >
          <div
            aria-hidden
            className="absolute inset-0 opacity-40 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle at 80% 10%, color-mix(in srgb, var(--color-accent-500) 25%, transparent), transparent 50%)',
            }}
          />
          <div className="relative p-5">
            <div className="grid grid-cols-3 gap-3 place-items-center">
              <GlyphTile name="chest" size={54} />
              <GlyphTile name="back" size={54} />
              <GlyphTile name="shoulder" size={54} />
              <GlyphTile name="leg" size={54} />
              <GlyphTile name="arm" size={54} />
              <GlyphTile name="core" size={54} />
            </div>
            <div className="mt-5 flex items-center justify-center gap-2">
              <div className="h-px flex-1 bg-border" />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-tertiary">
                Altı temel kas grubu
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>
          </div>
        </Card>

        {/* Features */}
        <div className="mt-8 space-y-2.5 animate-fade-up">
          <FeatureRow
            icon={<Zap size={16} strokeWidth={2.2} />}
            title="Hızlı veri girişi"
            desc="Klavye açılmadan büyük +/− tuşlarıyla seti saniyede gir."
          />
          <FeatureRow
            icon={<LineChart size={16} strokeWidth={2.2} />}
            title="Geçmişten ders al"
            desc="Her hareketin önceki performansını anında gör."
          />
          <FeatureRow
            icon={<CloudOff size={16} strokeWidth={2.2} />}
            title="Çevrimdışı dayanıklı"
            desc="Bağlantı kesilse de set girişi durmaz; bağlanınca otomatik senkron."
          />
        </div>

        {/* CTAs */}
        <div className="mt-9 space-y-2.5 animate-fade-up">
          <Link
            href="/signup"
            className="group relative overflow-hidden flex items-center gap-3 h-[60px] rounded-[16px] px-5 bg-[linear-gradient(180deg,var(--color-accent-500),var(--color-accent-700))] text-white font-semibold text-[15px] tracking-[-0.005em] shadow-[inset_0_1px_0_rgb(255_255_255_/_0.18),0_8px_24px_-8px_var(--color-accent-950),0_1px_2px_rgb(0_0_0_/_0.4)] transition-transform active:scale-[0.99]"
          >
            <span className="flex-1">Hesap Oluştur</span>
            <ArrowRight
              size={18}
              strokeWidth={2.4}
              className="transition-transform group-hover:translate-x-0.5"
            />
          </Link>
          <Link
            href="/login"
            className="flex items-center justify-center h-12 rounded-[14px] bg-surface-2 text-fg-secondary font-semibold text-[14px] shadow-[inset_0_0_0_0.5px_var(--color-border)] transition-all active:scale-[0.98]"
          >
            Zaten hesabım var · Giriş Yap
          </Link>
        </div>

        {/* Signature footer */}
        <div className="mt-auto pt-12">
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <Eyebrow>Tasarım & Geliştirme</Eyebrow>
            <div className="h-px flex-1 bg-border" />
          </div>
          <p className="text-center text-fg font-semibold text-[18px] tracking-[-0.01em] mt-3">
            Yiğitcan Teke
          </p>
        </div>
      </div>
    </div>
  )
}

function FeatureRow({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode
  title: string
  desc: string
}) {
  return (
    <div className="flex items-start gap-3 p-3.5 rounded-[14px] bg-surface-dim shadow-[inset_0_0_0_0.5px_var(--color-border)]">
      <div className="w-9 h-9 rounded-[10px] bg-accent-soft text-accent-300 shadow-[inset_0_0_0_0.5px_var(--color-accent-border)] flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-fg font-semibold text-[14px] tracking-[-0.005em]">
          {title}
        </p>
        <p className="text-fg-tertiary text-[12.5px] mt-0.5 leading-snug">
          {desc}
        </p>
      </div>
    </div>
  )
}
