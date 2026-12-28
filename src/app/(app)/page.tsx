import { createClient } from '@/lib/supabase/server'
import { setVolumeKg } from '@/lib/weight'
import { tryWithFallback } from '@/lib/safe-query'
import Link from 'next/link'
import {
  Plus,
  Flame,
  ChevronRight,
  Dumbbell,
  Zap,
  LineChart,
  CloudOff,
  ArrowRight,
  Pencil,
} from 'lucide-react'
import { formatDate } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Eyebrow } from '@/components/ui/eyebrow'
import { BigNum } from '@/components/ui/big-num'
import { Glyph, GlyphTile } from '@/components/glyphs/glyph'
import { workoutMuscleGlyph } from '@/lib/glyph-map'
import { getOrAutoCloseActiveWorkout } from '@/lib/active-workout'
import { ActiveWorkoutBanner } from '@/components/workout/active-workout-banner'
import { PrefetchLink } from '@/components/ui/prefetch-link'
import { ProgramStartCard } from '@/components/workout/program-start-card'
import { cycleState } from '@/lib/program'
import type { Program } from '@/types'
import { isDesktopRequest } from '@/lib/is-desktop'
import { fetchTraining } from '@/lib/training'
import { DesktopDashboard } from '@/components/desktop/dashboard'

export const dynamic = 'force-dynamic'

const DAY_LABELS = ['P', 'S', 'Ç', 'P', 'C', 'C', 'P']

export default async function DashboardPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return <UnauthedSplash />
  }

  // Tüm sorguları paralel başlat — geçiş süresini ~5x → ~2x'e indirir.
  // Hafta seti sorgusu weight_unit kolonuna referans verir; migration
  // çalıştırılmamışsa fallback ile kolonsuz sürümü dener.
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString()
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
      weight_unit?: 'kg' | 'lbs'
      reps: number | null
      workout: { started_at?: string; user_id?: string } | null
    }>(
      () =>
        supabase
          .from('workout_sets')
          .select('weight_kg, weight_unit, reps, workout:workouts!inner(started_at, user_id)')
          .neq('set_type', 'warmup')
          .gte('workout.started_at', sevenDaysAgo),
      () =>
        supabase
          .from('workout_sets')
          .select('weight_kg, reps, workout:workouts!inner(started_at, user_id)')
          .neq('set_type', 'warmup')
          .gte('workout.started_at', sevenDaysAgo)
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
    .slice(0, 5)

  const weekVolume = (weekSets ?? []).reduce(
    (acc, s) =>
      acc + setVolumeKg(Number(s.weight_kg), s.reps ?? 0, (s.weight_unit as 'kg' | 'lbs') ?? 'kg'),
    0
  )

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const monday = new Date(today)
  const dayOfWeek = (today.getDay() + 6) % 7
  monday.setDate(today.getDate() - dayOfWeek)

  const weekDayActive = [false, false, false, false, false, false, false]
  const weekWorkoutDates = new Set<string>()
  for (const s of weekSets ?? []) {
    const wo = s.workout as { started_at?: string } | null
    if (!wo?.started_at) continue
    const d = new Date(wo.started_at)
    d.setHours(0, 0, 0, 0)
    const diff = Math.floor((d.getTime() - monday.getTime()) / 86400000)
    if (diff >= 0 && diff < 7) {
      weekDayActive[diff] = true
      weekWorkoutDates.add(d.toISOString().slice(0, 10))
    }
  }
  const weekWorkoutCount = weekWorkoutDates.size

  const now = new Date()
  const dayName = new Intl.DateTimeFormat('tr-TR', {
    weekday: 'long',
    timeZone: 'Europe/Istanbul',
  }).format(now)
  const dayNumber = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Europe/Istanbul',
  }).format(now)
  const greeting = `${dayName.charAt(0).toUpperCase() + dayName.slice(1)} · ${dayNumber}`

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
      {/* Header greeting */}
      <div className="px-1 pt-2 pb-1">
        <Eyebrow tone="accent">{greeting}</Eyebrow>
        <Link
          href="/profile"
          aria-label="Profilini düzenle"
          className="group mt-1 inline-flex items-baseline gap-2 text-[26px] font-semibold text-fg tracking-[-0.02em] transition-colors hover:text-fg-secondary"
        >
          {helloText}
          <Pencil
            size={15}
            className="text-fg-quaternary opacity-0 group-hover:opacity-100 transition-opacity"
            strokeWidth={2.2}
          />
        </Link>
        <p className="text-[14.5px] text-fg-tertiary mt-0.5 tracking-[-0.005em]">
          Bugün hangi kası çalıştıracaksın?
        </p>
      </div>

      {/* Hero: Bu Hafta */}
      <Card
        padding={0}
        className="relative overflow-hidden bg-[linear-gradient(135deg,var(--color-accent-950)_0%,var(--color-surface)_60%)]"
      >
        <div
          className="absolute inset-0 opacity-40 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 30%, color-mix(in srgb, var(--color-accent-500) 15%, transparent), transparent 50%)',
          }}
        />
        <div
          className="absolute -right-3.5 -bottom-3.5 text-accent-900 opacity-60 pointer-events-none"
          style={{ transform: 'rotate(-12deg)' }}
        >
          <Glyph name="chest" size={110} />
        </div>

        <div className="relative p-[18px] flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow>Bu Hafta</Eyebrow>
            <div className="inline-flex items-center gap-1 bg-surface-3 rounded-full px-2.5 py-1 text-[11.5px] font-semibold text-amber-400 shadow-[inset_0_0_0_0.5px_rgb(245_158_11_/_0.2)] whitespace-nowrap">
              <Flame size={13} strokeWidth={2} fill="currentColor" />
              <span className="text-fg-secondary">{weekWorkoutCount} antrenman</span>
            </div>
          </div>

          <div className="flex gap-6 items-baseline">
            <BigNum value={weekWorkoutCount} unit="antrenman" size={42} />
            <div className="w-px h-9 bg-border self-center" />
            <BigNum
              value={weekVolume > 0 ? (weekVolume / 1000).toFixed(1) : '0'}
              unit="ton"
              size={42}
            />
          </div>

          <div className="flex gap-1.5 mt-0.5">
            {DAY_LABELS.map((d, i) => {
              const done = weekDayActive[i]
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                  <div
                    className={`h-1.5 w-full rounded-full ${
                      done
                        ? 'bg-accent-600 shadow-[0_0_0_0.5px_var(--color-accent-border)]'
                        : 'bg-surface-3 shadow-[inset_0_0_0_0.5px_var(--color-border)]'
                    }`}
                  />
                  <div className="text-[10px] text-fg-tertiary font-semibold">{d}</div>
                </div>
              )
            })}
          </div>
        </div>
      </Card>

      {/* Aktif antrenman banner VEYA primary CTA */}
      {activeWorkout ? (
        <ActiveWorkoutBanner
          workoutId={activeWorkout.id}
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
          className="relative overflow-hidden h-[76px] rounded-[18px] flex items-center gap-3.5 px-[18px] bg-[linear-gradient(180deg,var(--color-accent-500),var(--color-accent-700))] text-white shadow-[inset_0_1px_0_rgb(255_255_255_/_0.18),0_8px_24px_-8px_var(--color-accent-950),0_1px_2px_rgb(0_0_0_/_0.4)] transition-transform active:scale-[0.99]"
        >
          <div className="w-[50px] h-[50px] rounded-[14px] bg-black/20 flex items-center justify-center shadow-[inset_0_0_0_0.5px_rgb(255_255_255_/_0.15)]">
            <Plus size={26} strokeWidth={2.5} />
          </div>
          <div className="flex-1 text-left">
            <Eyebrow className="!text-white/70">Yeni</Eyebrow>
            <div className="text-[19px] font-semibold tracking-[-0.015em] mt-0.5">
              Antrenman Başlat
            </div>
          </div>
          <ChevronRight className="opacity-70" />
        </Link>
      )}

      {/* Son antrenmanlar */}
      <div className="px-1 pt-1 flex items-center justify-between">
        <Eyebrow>Son Antrenmanlar</Eyebrow>
        <Link
          href="/history"
          className="text-fg-tertiary text-[12px] font-semibold inline-flex items-center gap-0.5"
        >
          Tümü <ChevronRight size={12} />
        </Link>
      </div>

      <div className="flex flex-col gap-2">
        {recentWorkouts.length === 0 ? (
          <div className="text-center py-10 px-4 rounded-2xl bg-surface-dim shadow-[inset_0_0_0_0.5px_var(--color-border)]">
            <p className="text-fg-tertiary text-sm">
              Henüz antrenman yok. İlkini başlatmaya ne dersin?
            </p>
          </div>
        ) : (
          recentWorkouts.map(w => {
            const muscle = workoutMuscleGlyph(w.name)
            const setCount = countMap[w.id] ?? 0
            return (
              <PrefetchLink
                key={w.id}
                href={`/workout/${w.id}`}
                className="block"
              >
                <Card
                  padding={12}
                  className="flex items-center gap-3 transition-transform active:scale-[0.99]"
                >
                  <GlyphTile name={muscle} size={44} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold text-fg tracking-[-0.01em] truncate">
                      {w.name ?? 'Antrenman'}
                    </div>
                    <div className="text-[12px] text-fg-tertiary mt-0.5 flex items-center gap-1.5 tnum">
                      <span>{formatDate(w.started_at)}</span>
                      <span className="opacity-40">·</span>
                      <span>{setCount} set</span>
                    </div>
                  </div>
                  <ChevronRight size={14} className="text-fg-quaternary shrink-0" />
                </Card>
              </PrefetchLink>
            )
          })
        )}
      </div>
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
            desc="Her egzersizin önceki performansını anında gör."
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
