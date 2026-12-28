import type { WeightUnit } from '@/types'
import type { SetRow } from '@/lib/training'
import { toCanonicalKg } from '@/lib/weight'

export interface PreviousSet {
  weight_kg: number
  weight_unit: WeightUnit
  reps: number
  rir: number | null
  set_number: number
}

export interface LastPerformance {
  workoutId: string
  workoutDate: string
  sets: PreviousSet[]
}

export type LastPerformanceMap = Record<string, LastPerformance>

/**
 * Her egzersiz için, en son yapıldığı antrenmandaki çalışma setleri.
 * `excludeWorkoutId` devam eden antrenmanı "önceki performans"tan ayırır.
 */
export function lastPerformanceMap(
  sets: SetRow[],
  excludeWorkoutId?: string | null
): LastPerformanceMap {
  const map: LastPerformanceMap = {}
  const recent = sets
    .filter(s => s.set_type !== 'warmup' && s.workout_id !== excludeWorkoutId)
    .sort((a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at))
  for (const s of recent) {
    const perf = (map[s.exercise_id] ??= {
      workoutId: s.workout_id,
      workoutDate: s.completed_at,
      sets: [],
    })
    if (perf.workoutId !== s.workout_id) continue
    perf.sets.push({
      weight_kg: s.weight_kg,
      weight_unit: s.weight_unit ?? 'kg',
      reps: s.reps ?? 0,
      rir: s.rir,
      set_number: s.set_number,
    })
  }
  for (const perf of Object.values(map)) {
    perf.sets = dropUnmarkedWarmups(perf.sets.sort((a, b) => a.set_number - b.set_number))
  }
  return map
}

/**
 * Isınma olarak işaretlenmeden girilmiş baştaki hafif setleri (en ağır setin
 * %60'ından azı) ayıklar; yoksa sonraki antrenmana ısınma ağırlığı önerilir.
 */
function dropUnmarkedWarmups(sets: PreviousSet[]): PreviousSet[] {
  const kg = (s: PreviousSet) => toCanonicalKg(s.weight_kg, s.weight_unit)
  const top = Math.max(0, ...sets.map(kg))
  const first = sets.findIndex(s => kg(s) >= top * 0.6)
  return first > 0 ? sets.slice(first) : sets
}

/**
 * Tile/etiket için kompakt özet metni — birimi taşır.
 */
export function summarizeLastPerformance(perf: LastPerformance): string {
  const { sets } = perf
  if (sets.length === 0) return ''

  const first = sets[0]
  const allUniform = sets.every(
    s => s.weight_kg === first.weight_kg && s.reps === first.reps
  )

  if (allUniform) {
    if (sets.length === 1) {
      return `${formatNum(first.weight_kg)} ${first.weight_unit} × ${first.reps}`
    }
    return `${formatNum(first.weight_kg)} ${first.weight_unit} × ${first.reps}`
  }

  const heaviest = sets.reduce(
    (best, s) => (s.weight_kg > best.weight_kg ? s : best),
    sets[0]
  )
  return `${formatNum(heaviest.weight_kg)} ${heaviest.weight_unit} × ${heaviest.reps}`
}

function formatNum(w: number): string {
  return String(w).replace('.', ',')
}
