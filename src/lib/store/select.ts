import type { ActiveExercise, Exercise, Workout } from '@/types'
import type { TrainingData } from '@/lib/training'
import { ACTIVE_WORKOUT_MAX_MS, type Data } from '.'

/** Aynı veri nesnesi için hesabı bir kez yapar. */
function perData<T>(compute: (d: Data) => T): (d: Data) => T {
  const cache = new WeakMap<Data, T>()
  return d => {
    if (!cache.has(d)) cache.set(d, compute(d))
    return cache.get(d)!
  }
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'tr')

export const trainingOf = perData((d): TrainingData => {
  const muscleGroups = [...d.muscleGroups].sort(byName)
  const groups = new Map(muscleGroups.map(m => [m.id, m]))
  const used = new Set(d.sets.map(s => s.workout_id))
  const now = Date.now()
  const workouts = d.workouts
    .filter(w => used.has(w.id))
    .flatMap((w): Workout[] => {
      if (w.finished_at) return [w]
      // Açık unutulmuş: bağlantı gelince böyle kapatılacak, şimdiden öyle göster
      const end = new Date(w.started_at).getTime() + ACTIVE_WORKOUT_MAX_MS
      return end <= now ? [{ ...w, finished_at: new Date(end).toISOString() }] : []
    })
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
  const done = new Set(workouts.map(w => w.id))
  const sets = d.sets
    .filter(s => done.has(s.workout_id))
    .sort((a, b) => a.exercise_order - b.exercise_order || a.set_number - b.set_number)
  return {
    workouts,
    sets: sets.filter(s => s.set_type !== 'warmup'),
    warmups: sets.filter(s => s.set_type === 'warmup'),
    exercises: d.exercises
      .map(e => ({ ...e, muscle_group: groups.get(e.muscle_group_id ?? '') }))
      .sort(byName),
    muscleGroups,
  }
})

export const programsOf = perData(d =>
  [...d.programs].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
)

/** Devam eden antrenman: açık, en az bir seti var ve unutulmamış. */
export function activeWorkoutOf(d: Data): Workout | null {
  const used = new Set(d.sets.map(s => s.workout_id))
  const open = d.workouts
    .filter(
      w =>
        !w.finished_at &&
        used.has(w.id) &&
        Date.now() - new Date(w.started_at).getTime() < ACTIVE_WORKOUT_MAX_MS
    )
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
  return open[0] ?? null
}

/** Antrenmanın setlerini hareket bloklarına ayırır. */
export function blocksOf(d: Data, workoutId: string): ActiveExercise[] {
  const exercises = new Map(trainingOf(d).exercises.map(e => [e.id, e]))
  const blocks = new Map<number, ActiveExercise>()
  const own = d.sets
    .filter(s => s.workout_id === workoutId)
    .sort((a, b) => a.exercise_order - b.exercise_order || a.set_number - b.set_number)
  for (const s of own) {
    const exercise = exercises.get(s.exercise_id) as Exercise | undefined
    if (!exercise) continue
    let block = blocks.get(s.exercise_order)
    if (!block) {
      block = { exercise, exercise_order: s.exercise_order, sets: [] }
      blocks.set(s.exercise_order, block)
    }
    block.sets.push({
      id: s.id,
      exercise_order: s.exercise_order,
      set_number: s.set_number,
      weight_kg: s.weight_kg,
      weight_unit: s.weight_unit ?? exercise.weight_unit ?? 'kg',
      reps: s.reps ?? 0,
      rir: s.rir ?? 2,
      set_type: s.set_type,
      completed: true,
    })
  }
  return [...blocks.values()]
}
