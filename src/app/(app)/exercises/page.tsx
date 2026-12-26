import { createClient } from '@/lib/supabase/server'
import type { Exercise, MuscleGroup } from '@/types'
import { isDesktopRequest } from '@/lib/is-desktop'
import { fetchTraining } from '@/lib/training'
import { ExercisesClient } from './exercises-client'
import { ExercisesDesktop } from './exercises-desktop'

export const dynamic = 'force-dynamic'

export default async function ExercisesPage() {
  const supabase = await createClient()
  const desktop = await isDesktopRequest()

  const [{ data: exercises }, { data: muscleGroups }, training] = await Promise.all([
    supabase
      .from('exercises')
      .select('*, muscle_group:muscle_groups(*)')
      .order('is_favorite', { ascending: false })
      .order('name'),
    supabase.from('muscle_groups').select('*').order('name'),
    desktop ? fetchTraining(supabase) : null,
  ])

  return (
    <>
      {training && <ExercisesDesktop data={training} />}
      <div className={training ? 'lg:hidden' : undefined}>
        <ExercisesClient
          initialExercises={(exercises ?? []) as Exercise[]}
          muscleGroups={(muscleGroups ?? []) as MuscleGroup[]}
        />
      </div>
    </>
  )
}
