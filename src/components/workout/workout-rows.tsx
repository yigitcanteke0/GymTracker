import { ChevronRight } from 'lucide-react'
import type { Workout } from '@/types'
import { PrefetchLink } from '@/components/ui/prefetch-link'
import { formatShortDate } from '@/lib/utils'

interface WorkoutRowsProps {
  workouts: Pick<Workout, 'id' | 'name' | 'started_at'>[]
  setCounts: Record<string, number>
}

/** Antrenman listesi: ad, tarih, set sayısı. Ayrıntı dokununca açılır. */
export function WorkoutRows({ workouts, setCounts }: WorkoutRowsProps) {
  return (
    <ul className="rounded-[18px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)] overflow-hidden">
      {workouts.map((w, i) => (
        <li key={w.id} className={i > 0 ? 'border-t border-border' : undefined}>
          <PrefetchLink
            href={`/workout/${w.id}`}
            className="min-h-[56px] pl-4 pr-3 flex items-center gap-3 active:bg-surface-3 transition-colors"
          >
            <span className="flex-1 min-w-0 truncate text-[15.5px] font-semibold tracking-[-0.01em]">
              {w.name || 'Antrenman'}
            </span>
            <span className="text-[14px] text-fg-tertiary tnum">
              {formatShortDate(w.started_at)}, {setCounts[w.id] ?? 0} set
            </span>
            <ChevronRight size={16} className="text-fg-quaternary shrink-0" />
          </PrefetchLink>
        </li>
      ))}
    </ul>
  )
}
