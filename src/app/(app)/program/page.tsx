import { createClient } from '@/lib/supabase/server'
import type { Exercise, MuscleGroup, Program } from '@/types'
import { ProgramClient } from './program-client'

export const dynamic = 'force-dynamic'

export default async function ProgramPage() {
  const supabase = await createClient()

  const [{ data: programs }, { data: exercises }, { data: muscleGroups }] =
    await Promise.all([
      supabase.from('programs').select('*').order('created_at'),
      supabase.from('exercises').select('*').order('name'),
      supabase.from('muscle_groups').select('*').order('name'),
    ])

  return (
    <ProgramClient
      initialPrograms={(programs ?? []) as Program[]}
      initialExercises={(exercises ?? []) as Exercise[]}
      muscleGroups={(muscleGroups ?? []) as MuscleGroup[]}
    />
  )
}
