import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { ActiveExercise, Exercise, Workout, WorkoutSet } from '@/types'
import { WorkoutDetail } from './workout-detail'

export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function WorkoutDetailPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createClient()

  const [{ data: workout, error }, { data: sets }] = await Promise.all([
    supabase.from('workouts').select('*').eq('id', id).single(),
    supabase
      .from('workout_sets')
      .select('*, exercise:exercises(*)')
      .eq('workout_id', id)
      .order('exercise_order')
      .order('set_number'),
  ])
  if (error || !workout) notFound()

  const blocks = new Map<number, ActiveExercise>()
  for (const s of (sets ?? []) as WorkoutSet[]) {
    const exercise = s.exercise as Exercise
    let block = blocks.get(s.exercise_order)
    if (!block) {
      block = { exercise, exercise_order: s.exercise_order, sets: [] }
      blocks.set(s.exercise_order, block)
    }
    block.sets.push({
      id: s.id,
      exercise_order: s.exercise_order,
      set_number: s.set_number,
      weight_kg: Number(s.weight_kg),
      weight_unit: s.weight_unit ?? exercise.weight_unit ?? 'kg',
      reps: s.reps ?? 0,
      rir: s.rir ?? 2,
      set_type: s.set_type,
      completed: true,
    })
  }

  return <WorkoutDetail workout={workout as Workout} initialBlocks={[...blocks.values()]} />
}
