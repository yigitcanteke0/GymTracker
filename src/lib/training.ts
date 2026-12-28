import type { SupabaseClient } from '@supabase/supabase-js'
import type { Exercise, MuscleGroup, SetType, WeightUnit, Workout } from '@/types'
import { KG_PER_LBS, setVolumeKg, toCanonicalKg } from '@/lib/weight'
import { istanbulWeekStart } from '@/lib/program'

export interface SetRow {
  id: string
  workout_id: string
  exercise_id: string
  exercise_order: number
  set_number: number
  weight_kg: number
  weight_unit: WeightUnit
  reps: number | null
  rir: number | null
  set_type: SetType
}

export interface TrainingData {
  /** Bitmiş ve en az bir seti olan antrenmanlar, yeniden eskiye. */
  workouts: Workout[]
  /** Çalışma setleri; istatistikler bunlardan hesaplanır. */
  sets: SetRow[]
  warmups: SetRow[]
  exercises: Exercise[]
  muscleGroups: MuscleGroup[]
}

const PAGE = 1000 // PostgREST'in tek istekteki satır sınırı

async function fetchAllSets(supabase: SupabaseClient): Promise<SetRow[]> {
  const out: SetRow[] = []
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from('workout_sets')
      .select('id, workout_id, exercise_id, exercise_order, set_number, weight_kg, weight_unit, reps, rir, set_type')
      .order('id')
      .range(from, from + PAGE - 1)
    out.push(...((data ?? []) as SetRow[]))
    if (!data || data.length < PAGE) break
  }
  return out
    .map(s => ({ ...s, weight_kg: Number(s.weight_kg) }))
    .sort((a, b) => a.exercise_order - b.exercise_order || a.set_number - b.set_number)
}

export async function fetchTraining(supabase: SupabaseClient): Promise<TrainingData> {
  const [{ data: workouts }, sets, { data: exercises }, { data: muscleGroups }] =
    await Promise.all([
      supabase
        .from('workouts')
        .select('*')
        .not('finished_at', 'is', null)
        .order('started_at', { ascending: false }),
      fetchAllSets(supabase),
      supabase.from('exercises').select('*, muscle_group:muscle_groups(*)').order('name'),
      supabase.from('muscle_groups').select('*').order('name'),
    ])
  const withSets = new Set(sets.map(s => s.workout_id))
  const done = ((workouts ?? []) as Workout[]).filter(w => withSets.has(w.id))
  const doneIds = new Set(done.map(w => w.id))
  return {
    workouts: done,
    sets: sets.filter(s => doneIds.has(s.workout_id) && s.set_type !== 'warmup'),
    warmups: sets.filter(s => doneIds.has(s.workout_id) && s.set_type === 'warmup'),
    exercises: (exercises ?? []) as Exercise[],
    muscleGroups: (muscleGroups ?? []) as MuscleGroup[],
  }
}

export const setVolume = (s: SetRow) => setVolumeKg(s.weight_kg, s.reps ?? 0, s.weight_unit)

/** Epley, RIR eklenmiş tekrarla. 15 tekrarın üstünde güvenilir değil → null. */
export function estimated1RM(s: SetRow, unit: WeightUnit): number | null {
  const r = (s.reps ?? 0) + (s.rir ?? 0)
  if (!s.reps || s.weight_kg <= 0 || r > 15) return null
  return inUnit(s, unit) * (r <= 1 ? 1 : 1 + r / 30)
}

export function inUnit(s: SetRow, unit: WeightUnit): number {
  if (s.weight_unit === unit) return s.weight_kg
  const kg = toCanonicalKg(s.weight_kg, s.weight_unit)
  return unit === 'kg' ? kg : kg / KG_PER_LBS
}

export interface WeekBucket {
  start: number
  workouts: number
  sets: number
  tons: number
}

/** Son `count` hafta, eskiden yeniye; boş haftalar sıfır olarak yer alır. */
export function weeklyBuckets(data: TrainingData, count: number, now: number): WeekBucket[] {
  const week = 7 * 86400_000
  const thisWeek = istanbulWeekStart(now)
  const buckets = Array.from({ length: count }, (_, i) => ({
    start: thisWeek - (count - 1 - i) * week,
    workouts: 0,
    sets: 0,
    tons: 0,
  }))
  const byWorkout = new Map<string, WeekBucket>()
  for (const w of data.workouts) {
    const t = new Date(w.started_at).getTime()
    const i = Math.floor((t - buckets[0].start) / week)
    if (i < 0 || i >= count) continue
    buckets[i].workouts++
    byWorkout.set(w.id, buckets[i])
  }
  for (const s of data.sets) {
    const b = byWorkout.get(s.workout_id)
    if (!b) continue
    b.sets++
    b.tons += setVolume(s) / 1000
  }
  return buckets
}

export const nf = (n: number, digits = 1) =>
  n.toLocaleString('tr-TR', { maximumFractionDigits: digits })
