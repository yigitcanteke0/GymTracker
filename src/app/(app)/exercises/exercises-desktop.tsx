'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Exercise } from '@/types'
import { inUnit, nf, type TrainingData } from '@/lib/training'
import { formatShortDate, cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { GlyphTile } from '@/components/glyphs/glyph'
import { exerciseGlyph } from '@/lib/glyph-map'
import { AddExerciseModal } from '@/components/workout/add-exercise-modal'

const EQUIPMENT: Record<Exercise['equipment'], string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  machine: 'Makine',
  cable: 'Kablo',
  bodyweight: 'Vücut ağırlığı',
  other: 'Diğer',
}

type SortKey = 'name' | 'muscle' | 'equipment' | 'sets' | 'last' | 'best'
const COLUMNS: [SortKey, string, boolean][] = [
  ['name', 'Hareket', false],
  ['muscle', 'Kas grubu', false],
  ['equipment', 'Ekipman', false],
  ['sets', 'Toplam set', true],
  ['last', 'Son yapılış', true],
  ['best', 'En ağır set', true],
]

export function ExercisesDesktop({ data }: { data: TrainingData }) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'last', desc: true })
  const [editing, setEditing] = useState<Exercise | 'new' | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [error, setError] = useState('')

  const rows = useMemo(() => {
    const date = new Map(data.workouts.map(w => [w.id, w.started_at]))
    const all = data.exercises.map(e => {
      const own = data.sets.filter(s => s.exercise_id === e.id)
      return {
        e,
        muscle: e.muscle_group?.name ?? '',
        sets: own.length,
        last: own.reduce((a, s) => {
          const d = date.get(s.workout_id)!
          return d > a ? d : a
        }, ''),
        best: Math.max(0, ...own.map(s => inUnit(s, e.weight_unit))),
      }
    })
    const q = query.trim().toLowerCase()
    const value = (r: (typeof all)[number]) =>
      sort.key === 'name' ? r.e.name : sort.key === 'equipment' ? EQUIPMENT[r.e.equipment] : r[sort.key]
    return all
      .filter(r => r.e.name.toLowerCase().includes(q) && (!group || r.e.muscle_group_id === group))
      .sort((a, b) => {
        const [x, y] = [value(a), value(b)]
        const c =
          typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y), 'tr')
        return (sort.desc ? -c : c) || a.e.name.localeCompare(b.e.name, 'tr')
      })
  }, [data, query, group, sort])

  const toggleFav = async (e: Exercise) => {
    const res = await createClient()
      .from('exercises')
      .update({ is_favorite: !e.is_favorite })
      .eq('id', e.id)
    if (res.error) setError('Favori kaydedilemedi. Tekrar dene.')
    else router.refresh()
  }

  const remove = async (e: Exercise) => {
    setError('')
    setConfirm(null)
    const supabase = createClient()
    const { data: programs, error: readErr } = await supabase.from('programs').select('name, days')
    const used = (programs ?? []).find(p =>
      (p.days as { exercises: { exercise_id: string }[] }[]).some(d =>
        d.exercises.some(x => x.exercise_id === e.id)
      )
    )
    if (used) {
      setError(`${e.name}, “${used.name}” programında kullanılıyor. Önce programdan kaldır.`)
      return
    }
    const res = readErr ? { error: readErr } : await supabase.from('exercises').delete().eq('id', e.id)
    if (res.error) setError(`${e.name} silinemedi. Tekrar dene.`)
    else router.refresh()
  }

  return (
    <div className="hidden lg:flex flex-col gap-4 px-7 py-6">
      <header className="flex items-center gap-4">
        <h1 className="flex-1 text-[24px] font-semibold tracking-[-0.02em]">Hareketler</h1>
        <div className="w-[280px] h-10 px-3 rounded-[11px] bg-surface-3 flex items-center gap-2">
          <Search size={15} className="text-fg-tertiary" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Hareket ara"
            aria-label="Hareket ara"
            className="flex-1 min-w-0 bg-transparent !text-[14px] outline-none placeholder:text-fg-tertiary"
          />
        </div>
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus size={15} /> Yeni hareket
        </Button>
      </header>
      <div className="flex flex-wrap gap-1.5">
        <Chip active={!group} onClick={() => setGroup(null)}>
          Tümü
        </Chip>
        {data.muscleGroups.map(m => (
          <Chip key={m.id} active={group === m.id} onClick={() => setGroup(group === m.id ? null : m.id)}>
            {m.name}
          </Chip>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-[13.5px] text-red-400">
          {error}
        </p>
      )}

      <table className="w-full text-[14px] tnum">
        <thead>
          <tr className="text-[13px] text-fg-tertiary">
            {COLUMNS.map(([key, label, right]) => (
              <th
                key={key}
                aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : undefined}
                className={cn('font-medium pb-2', right ? 'text-right' : 'text-left')}
              >
                <button
                  onClick={() =>
                    setSort(s => ({ key, desc: s.key === key ? !s.desc : right }))
                  }
                  className={cn(
                    'inline-flex items-center gap-1 hover:text-fg',
                    sort.key === key && 'text-fg'
                  )}
                >
                  {label}
                  {sort.key === key && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                </button>
              </th>
            ))}
            <th className="w-[150px]">
              <span className="sr-only">İşlemler</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ e, muscle, sets, last, best }) => (
            <tr key={e.id} className="group border-t border-border hover:bg-surface-dim">
              <td className="py-2">
                <span className="flex items-center gap-3">
                  <GlyphTile name={exerciseGlyph(e.name, e.equipment)} size={34} />
                  {sets > 0 ? (
                    <Link href={`/progress?e=${e.id}`} className="font-semibold hover:text-accent-300">
                      {e.name}
                    </Link>
                  ) : (
                    <span className="font-semibold">{e.name}</span>
                  )}
                </span>
              </td>
              <td className="text-fg-secondary">{muscle || '–'}</td>
              <td className="text-fg-secondary">{EQUIPMENT[e.equipment]}</td>
              <td className="text-right text-fg-secondary">{sets || '–'}</td>
              <td className="text-right text-fg-secondary">{last ? formatShortDate(last) : '–'}</td>
              <td className="text-right text-fg-secondary">
                {best > 0 ? `${nf(best, 2)} ${e.weight_unit}` : '–'}
              </td>
              <td>
                <span className="flex justify-end items-center gap-0.5 pl-3">
                  {e.user_id === null ? (
                    <span className="text-[12.5px] text-fg-tertiary pr-2">Hazır hareket</span>
                  ) : confirm === e.id ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                        Vazgeç
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => remove(e)}>
                        Sil
                      </Button>
                    </>
                  ) : (
                    <>
                      <IconAction label={`${e.name} favori`} onClick={() => toggleFav(e)}>
                        <Star
                          size={16}
                          className={e.is_favorite ? 'text-amber-500' : undefined}
                          fill={e.is_favorite ? 'currentColor' : 'none'}
                        />
                      </IconAction>
                      <IconAction label={`${e.name} düzenle`} onClick={() => setEditing(e)}>
                        <Pencil size={15} />
                      </IconAction>
                      {sets === 0 && (
                        <IconAction label={`${e.name} sil`} onClick={() => setConfirm(e.id)}>
                          <Trash2 size={15} />
                        </IconAction>
                      )}
                    </>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <p className="text-[14px] text-fg-tertiary">Bu aramayla eşleşen hareket yok.</p>
      )}

      {editing && (
        <AddExerciseModal
          muscleGroups={data.muscleGroups}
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

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="w-8 h-8 rounded-[9px] flex items-center justify-center text-fg-tertiary hover:text-fg hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-accent-400"
    >
      {children}
    </button>
  )
}
