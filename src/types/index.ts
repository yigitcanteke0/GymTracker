export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other'
export type SetType = 'warmup' | 'working' | 'dropset'
export type WeightUnit = 'kg' | 'lbs'

export interface MuscleGroup {
  id: string
  user_id: string | null
  name: string
  icon: string
  color: string
  created_at: string
}

export interface Exercise {
  id: string
  user_id: string | null
  name: string
  muscle_group_id: string | null
  secondary_muscle_ids: string[]
  equipment: Equipment
  /** Bu egzersizin tercih edilen ağırlık birimi — yeni set'ler için varsayılan. */
  weight_unit: WeightUnit
  icon: string
  is_favorite: boolean
  instructions: string | null
  created_at: string
  muscle_group?: MuscleGroup
}

export interface Workout {
  id: string
  user_id: string
  name: string | null
  started_at: string
  finished_at: string | null
  notes: string | null
  created_at: string
  program_id?: string | null
  program_day_id?: string | null
}

/** Programdaki bir hareket için hedefler. RIR null = belirtilmemiş, 0 = failure. */
export interface ProgramTarget {
  warmup_sets: number
  sets: number
  reps_min: number
  reps_max: number
  rir_min: number | null
  rir_max: number | null
  /** Listede hemen altındaki hareketle dönüşümlü yapılır. */
  superset_with_next: boolean
  /** Setler arası dinlenme (sn). Boşsa 90. */
  rest_sec?: number | null
  /** Koltuk ayarı, tutuş gibi kısa not. */
  note?: string
}

export interface ProgramExercise extends ProgramTarget {
  id: string
  exercise_id: string
  /** Egzersiz silinmişse gösterilecek ad. */
  name: string
}

export interface ProgramDay {
  id: string
  name: string
  /** 0 = Pazartesi … 6 = Pazar, null = güne bağlı değil */
  weekday: number | null
  exercises: ProgramExercise[]
}

export interface Program {
  id: string
  user_id: string
  name: string
  days: ProgramDay[]
  is_active: boolean
  created_at: string
}

export interface WorkoutSet {
  id: string
  workout_id: string
  exercise_id: string
  exercise_order: number
  set_number: number
  /** Kullanıcının girdiği ham ağırlık değeri. Birimi `weight_unit` belirler. */
  weight_kg: number
  weight_unit: WeightUnit
  reps: number | null
  rir: number | null
  set_type: SetType
  completed_at: string
  notes: string | null
  exercise?: Exercise
}

// UI-only: egzersiz + setleri birleştirilmiş
export interface WorkoutExerciseGroup {
  exercise: Exercise
  exercise_order: number
  sets: WorkoutSet[]
}

// Aktif antrenman state
export interface ActiveSet {
  id?: string
  exercise_order: number
  set_number: number
  /** Ham değer; birim weight_unit. */
  weight_kg: number
  weight_unit: WeightUnit
  reps: number
  rir: number
  set_type: SetType
  completed: boolean
}

export interface ActiveExercise {
  exercise: Exercise
  exercise_order: number
  sets: ActiveSet[]
  /** Programdan geldiyse hedefler. */
  target?: ProgramTarget
  /** Yapılan ısınma seti sayısı — sadece arayüzde, geçmişe yazılmaz. */
  warmups_done?: number
}
