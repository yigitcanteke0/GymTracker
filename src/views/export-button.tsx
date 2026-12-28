'use client'

import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getState } from '@/lib/store'
import { trainingOf } from '@/lib/store/select'
import { exportToCSV } from '@/lib/utils'

export function HistoryExportButton({ full }: { full?: boolean }) {
  const handleExport = () => {
    const { data } = getState()
    if (!data) return
    const { exercises } = trainingOf(data)
    const rows = [...data.sets]
      .sort((a, b) => Date.parse(a.completed_at) - Date.parse(b.completed_at))
      .map(s => {
        const ex = exercises.find(e => e.id === s.exercise_id)
        const wo = data.workouts.find(w => w.id === s.workout_id)
        return {
          antrenman: wo?.name ?? '',
          tarih: wo?.started_at ?? '',
          egzersiz: ex?.name ?? '',
          kas_grubu: ex?.muscle_group?.name ?? '',
          ekipman: ex?.equipment ?? '',
          set_tipi: s.set_type,
          set_no: s.set_number,
          agirlik_kg: s.weight_kg,
          tekrar: s.reps,
          rir: s.rir,
          hacim_kg: s.weight_kg * (s.reps ?? 0),
        }
      })
    exportToCSV(rows, `tum-antrenmanlar-${new Date().toISOString().slice(0, 10)}`)
  }

  return (
    <Button variant="secondary" size={full ? 'lg' : 'sm'} onClick={handleExport}>
      <Download size={full ? 16 : 14} /> {full ? 'Tüm antrenmanları tablo olarak indir' : 'CSV'}
    </Button>
  )
}
