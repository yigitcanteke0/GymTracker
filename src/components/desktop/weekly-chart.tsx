'use client'

import { useState } from 'react'
import { nf, type WeekBucket } from '@/lib/training'
import { formatShortDate } from '@/lib/utils'
import { BarChart, Segmented } from './charts'

type Metric = 'sets' | 'tons' | 'workouts'
const OPTIONS = [
  ['sets', 'Set'],
  ['tons', 'Hacim'],
  ['workouts', 'Antrenman'],
] as const
const UNIT: Record<Metric, string> = { sets: 'set', tons: 'ton', workouts: 'antrenman' }

export function WeeklyChart({ weeks }: { weeks: WeekBucket[] }) {
  const [metric, setMetric] = useState<Metric>('sets')
  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Son {weeks.length} hafta</h2>
        <Segmented value={metric} options={OPTIONS} onChange={setMetric} label="Ölçü" />
      </div>
      {weeks.some(w => w.workouts > 0) ? (
        <BarChart
          title={`Haftalık ${UNIT[metric]}`}
          unit={UNIT[metric]}
          points={weeks.map(w => ({
            label: formatShortDate(new Date(w.start).toISOString()),
            value: w[metric],
            detail: `${w.workouts} antrenman, ${w.sets} set, ${nf(w.tons)} ton`,
          }))}
        />
      ) : (
        <p className="h-[220px] flex items-center justify-center text-[14px] text-fg-tertiary">
          Bu dönemde antrenman yok. İlk antrenmandan sonra grafik burada dolmaya başlar.
        </p>
      )}
    </>
  )
}
