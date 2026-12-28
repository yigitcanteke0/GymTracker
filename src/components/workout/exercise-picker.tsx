'use client'

import { useState, useMemo } from 'react'
import { Search, X, Plus } from 'lucide-react'
import { useData } from '@/lib/store'
import { trainingOf } from '@/lib/store/select'
import type { Exercise } from '@/types'
import {
  lastPerformanceMap,
  summarizeLastPerformance,
  type LastPerformanceMap,
  type PreviousSet,
} from '@/lib/last-performance'
import { Chip } from '@/components/ui/chip'
import { AddExerciseModal } from './add-exercise-modal'

interface ExercisePickerProps {
  onSelect: (exercise: Exercise, previousSets?: PreviousSet[]) => void
  onClose: () => void
  /** Aktif antrenmanın id'si — "önceki performans" hesaplanırken hariç tutulur. */
  excludeWorkoutId?: string | null
}

export function ExercisePicker({
  onSelect,
  onClose,
  excludeWorkoutId,
}: ExercisePickerProps) {
  const [query, setQuery] = useState('')
  const data = useData()
  const { exercises, muscleGroups } = trainingOf(data)
  const lastPerfMap = useMemo(
    () => lastPerformanceMap(data.sets, excludeWorkoutId),
    [data.sets, excludeWorkoutId]
  )
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)

  // Son kullanılan egzersizler — workoutDate DESC
  const recentIds = useMemo(
    () =>
      Object.entries(lastPerfMap)
        .sort((a, b) => (b[1].workoutDate > a[1].workoutDate ? 1 : -1))
        .map(([id]) => id)
        .slice(0, 12),
    [lastPerfMap]
  )

  const filtered = exercises.filter(
    e =>
      e.name.toLowerCase().includes(query.toLowerCase()) &&
      (!selectedGroup || e.muscle_group_id === selectedGroup)
  )
  const byId = new Map(filtered.map(e => [e.id, e]))
  const recentExercises = recentIds.flatMap(id => byId.get(id) ?? [])

  const recentSet = new Set(recentExercises.map(e => e.id))
  const rest = filtered.filter(e => !recentSet.has(e.id))

  const handleSelect = (exercise: Exercise) => {
    onSelect(exercise, lastPerfMap[exercise.id]?.sets)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-bg animate-fade-up lg:px-[max(1rem,calc(50vw-420px))] lg:pt-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2.5 px-3.5 pb-2.5 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)]">
        <h2 className="text-[22px] font-semibold text-fg tracking-[-0.02em]">
          Hareket seç
        </h2>
        <button
          onClick={onClose}
          className="h-11 px-2 -mr-2 text-fg-secondary text-[15px] font-medium"
        >
          Vazgeç
        </button>
      </div>

      {/* Search + add */}
      <div className="px-3.5 pb-2.5 flex items-center gap-2">
        <div className="flex-1 h-11 rounded-[14px] bg-surface-2 shadow-[inset_0_0_0_0.5px_var(--color-border)] flex items-center px-3 gap-2">
          <Search size={16} className="text-fg-tertiary shrink-0" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Hareket ara"
            aria-label="Hareket ara"
            className="flex-1 bg-transparent text-fg outline-none text-[14px] font-medium tracking-[-0.005em] placeholder:text-fg-tertiary"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label="Temizle"
              className="text-fg-tertiary"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button
          onClick={() => setShowAdd(true)}
          aria-label="Yeni hareket oluştur"
          className="w-11 h-11 rounded-[14px] bg-accent-600 text-white shadow-[0_4px_12px_-4px_var(--color-accent-950),inset_0_1px_0_rgb(255_255_255_/_0.12)] flex items-center justify-center shrink-0 active:scale-[0.96] transition-transform"
        >
          <Plus size={18} strokeWidth={2.5} />
        </button>
      </div>

      {/* Muscle group filter */}
      <div className="flex gap-1.5 px-3.5 pb-3 overflow-x-auto scrollbar-none">
        <Chip active={!selectedGroup} onClick={() => setSelectedGroup(null)}>
          Tümü
        </Chip>
        {muscleGroups.map(mg => (
          <Chip
            key={mg.id}
            active={selectedGroup === mg.id}
            onClick={() =>
              setSelectedGroup(mg.id === selectedGroup ? null : mg.id)
            }
          >
            {mg.name}
          </Chip>
        ))}
      </div>

      {/* Grid list */}
      <div className="flex-1 overflow-y-auto px-3.5 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-fg-tertiary">
            <Search size={28} className="text-fg-quaternary" />
            <p className="text-sm">Eşleşen hareket yok. + ile ekleyebilirsin.</p>
          </div>
        ) : (
          <div className="space-y-5">
            {recentExercises.length > 0 && (
              <Section
                label="Son yaptıkların"
                exercises={recentExercises}
                lastPerfMap={lastPerfMap}
                onSelect={handleSelect}
              />
            )}
            {rest.length > 0 && (
              <Section
                label="Tüm hareketler"
                exercises={rest}
                lastPerfMap={lastPerfMap}
                onSelect={handleSelect}
              />
            )}
          </div>
        )}
      </div>

      {showAdd && (
        <AddExerciseModal
          muscleGroups={muscleGroups}
          onClose={() => setShowAdd(false)}
          onSaved={() => setShowAdd(false)}
        />
      )}
    </div>
  )
}

function Section({
  label,
  exercises,
  lastPerfMap,
  onSelect,
}: {
  label: string
  exercises: Exercise[]
  lastPerfMap: LastPerformanceMap
  onSelect: (e: Exercise) => void
}) {
  return (
    <section>
      <h3 className="px-1 mb-1 text-[14px] text-fg-tertiary">{label}</h3>
      <ul>
        {exercises.map(e => {
          const last = lastPerfMap[e.id]
          return (
            <li key={e.id} className="border-b border-border last:border-0">
              <button
                onClick={() => onSelect(e)}
                className="w-full min-h-[52px] px-1 py-2 flex items-center gap-3 text-left active:bg-surface-3"
              >
                <span className="flex-1 min-w-0 text-[15.5px] font-semibold tracking-[-0.005em]">
                  {e.name}
                </span>
                <span className="shrink-0 text-[14px] text-fg-tertiary tnum">
                  {last ? summarizeLastPerformance(last) : e.muscle_group?.name}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
