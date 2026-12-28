'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight, Plus, Search } from 'lucide-react'
import type { Exercise, MuscleGroup } from '@/types'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { AddExerciseModal } from '@/components/workout/add-exercise-modal'

interface ExercisesClientProps {
  initialExercises: Exercise[]
  muscleGroups: MuscleGroup[]
}

/** Telefon: kendi hareketlerin (dokununca düzenlenir) ve hazır kütüphane. */
export function ExercisesClient({ initialExercises, muscleGroups }: ExercisesClientProps) {
  const router = useRouter()
  const [group, setGroup] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Exercise | 'new' | null>(null)

  const q = query.trim().toLowerCase()
  const shown = initialExercises.filter(
    e => e.name.toLowerCase().includes(q) && (!group || e.muscle_group_id === group)
  )
  const muscleOf = (e: Exercise) => muscleGroups.find(m => m.id === e.muscle_group_id)?.name ?? ''
  const own = shown.filter(e => e.user_id !== null)
  const library = shown.filter(e => e.user_id === null)

  return (
    <div className="px-4 pb-32 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
      <div className="px-1 flex items-center justify-between">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Hareketler</h1>
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus size={16} strokeWidth={2.5} /> Yeni
        </Button>
      </div>

      <div className="mt-3 h-12 rounded-[14px] bg-surface-2 shadow-[inset_0_0_0_0.5px_var(--color-border)] flex items-center px-3.5 gap-2.5">
        <Search size={17} className="text-fg-tertiary shrink-0" />
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Hareket ara"
          aria-label="Hareket ara"
          className="flex-1 min-w-0 bg-transparent outline-none placeholder:text-fg-tertiary"
        />
      </div>
      <div className="mt-2.5 flex gap-1.5 overflow-x-auto scrollbar-none -mx-4 px-4">
        <Chip active={!group} onClick={() => setGroup(null)} className="h-10">
          Tümü
        </Chip>
        {muscleGroups.map(m => (
          <Chip
            key={m.id}
            active={group === m.id}
            onClick={() => setGroup(group === m.id ? null : m.id)}
            className="h-10"
          >
            {m.name}
          </Chip>
        ))}
      </div>

      {shown.length === 0 && (
        <p className="px-1 mt-5 text-[14.5px] text-fg-tertiary">
          Eşleşen hareket yok. “Yeni” ile ekleyebilirsin.
        </p>
      )}
      {own.length > 0 && (
        <section className="mt-5">
          <h2 className="px-1 mb-2 text-[14px] text-fg-tertiary">Senin hareketlerin</h2>
          <ul className="rounded-[18px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)] overflow-hidden">
            {own.map((e, i) => (
              <li key={e.id} className={i > 0 ? 'border-t border-border' : undefined}>
                <button
                  onClick={() => setEditing(e)}
                  aria-label={`${e.name}, düzenle`}
                  className="w-full min-h-[52px] pl-4 pr-3 py-2 flex items-center gap-3 text-left active:bg-surface-3"
                >
                  <span className="flex-1 min-w-0 text-[15px] font-semibold">{e.name}</span>
                  <span className="text-[14px] text-fg-tertiary">{muscleOf(e)}</span>
                  <ChevronRight size={16} className="text-fg-quaternary shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {library.length > 0 && (
        <section className="mt-5">
          <h2 className="px-1 mb-1 text-[14px] text-fg-tertiary">Hazır hareketler</h2>
          <ul className="px-1">
            {library.map((e, i) => (
              <li
                key={e.id}
                className={`min-h-[46px] py-2 flex items-center gap-3 ${i > 0 ? 'border-t border-border' : ''}`}
              >
                <span className="flex-1 min-w-0 text-[15px] text-fg-secondary">{e.name}</span>
                <span className="text-[14px] text-fg-tertiary">{muscleOf(e)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {editing && (
        <AddExerciseModal
          muscleGroups={muscleGroups}
          exercise={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
