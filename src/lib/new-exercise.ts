import type { Exercise } from '@/types'
import type { Change } from '@/lib/store'

export function newExercise(
  userId: string,
  fields: Pick<Exercise, 'name' | 'muscle_group_id' | 'equipment'> & Partial<Exercise>
): Change & { values: Exercise } {
  const values: Exercise = {
    id: crypto.randomUUID(),
    user_id: userId,
    secondary_muscle_ids: [],
    weight_unit: 'kg',
    icon: '🏋️',
    is_favorite: false,
    instructions: null,
    created_at: new Date().toISOString(),
    ...fields,
  }
  return { table: 'exercises', kind: 'insert', id: values.id, values }
}
