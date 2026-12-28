'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Download, Ellipsis, Plus, Trash2 } from 'lucide-react'
import type { ActiveExercise, ActiveSet, Exercise, Workout } from '@/types'
import type { PreviousSet } from '@/lib/last-performance'
import { createClient } from '@/lib/supabase/client'
import { isWarmup } from '@/lib/program'
import { setVolumeKg } from '@/lib/weight'
import { formatDate, formatMinutes } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { EntryPad, num, rowsOf } from '@/components/workout/workout-focus'
import { ExercisePicker } from '@/components/workout/exercise-picker'
import { downloadWorkoutCsv } from './export'

const iconBtn =
  'w-11 h-11 rounded-[13px] text-fg-secondary flex items-center justify-center active:bg-surface-3 focus-visible:outline-2 focus-visible:outline-accent-400'

interface WorkoutDetailProps {
  workout: Workout
  initialBlocks: ActiveExercise[]
}

/** Biten antrenmanın özeti. Sete dokununca aynı giriş paneliyle düzeltilir. */
export function WorkoutDetail({ workout, initialBlocks }: WorkoutDetailProps) {
  const router = useRouter()
  const [supabase] = useState(createClient)
  const [blocks, setBlocks] = useState(initialBlocks)
  const [name, setName] = useState(workout.name ?? '')
  const [savedName, setSavedName] = useState(workout.name ?? '')
  /** Panelde düzenlenen taslak; kaydedilene kadar listeye yansımaz. */
  const [draft, setDraft] = useState<{ block: ActiveExercise; idx: number } | null>(null)
  const [showMenu, setShowMenu] = useState(false)
  const [showPicker, setShowPicker] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const working = blocks.flatMap(b => b.sets).filter(s => !isWarmup(s))
  const tons =
    working.reduce((a, s) => a + setVolumeKg(s.weight_kg, s.reps, s.weight_unit), 0) / 1000

  const back = () => (window.history.length > 1 ? router.back() : router.push('/history'))
  const fail = () => setError('Kaydedilemedi. Bağlantını kontrol edip tekrar dene.')

  const openNew = (block: ActiveExercise) => {
    const last = block.sets[block.sets.length - 1]
    const set: ActiveSet = {
      ...last,
      id: undefined,
      set_type: 'working',
      set_number: Math.max(0, ...block.sets.map(s => s.set_number)) + 1,
    }
    setError('')
    setDraft({ block: { ...block, sets: [...block.sets, set] }, idx: block.sets.length })
  }

  const addExercise = (exercise: Exercise, previous?: PreviousSet[]) => {
    const order = Math.max(0, ...blocks.map(b => b.exercise_order)) + 1
    const p = previous?.[0]
    setShowPicker(false)
    setError('')
    setDraft({
      idx: 0,
      block: {
        exercise,
        exercise_order: order,
        sets: [
          {
            exercise_order: order,
            set_number: 1,
            weight_kg: p?.weight_kg ?? 0,
            weight_unit: p?.weight_unit ?? exercise.weight_unit ?? 'kg',
            reps: p?.reps ?? 10,
            rir: p?.rir ?? 2,
            set_type: 'working',
            completed: true,
          },
        ],
      },
    })
  }

  const saveDraft = async () => {
    if (!draft || busy) return
    const set = draft.block.sets[draft.idx]
    const values = {
      weight_kg: set.weight_kg,
      weight_unit: set.weight_unit,
      reps: set.reps,
      rir: isWarmup(set) ? null : set.rir,
      set_type: set.set_type,
    }
    setBusy(true)
    setError('')
    const res = set.id
      ? await supabase.from('workout_sets').update(values).eq('id', set.id).select('id').single()
      : await supabase
          .from('workout_sets')
          .insert({
            ...values,
            workout_id: workout.id,
            exercise_id: draft.block.exercise.id,
            exercise_order: set.exercise_order,
            set_number: set.set_number,
            completed_at: workout.finished_at ?? workout.started_at,
          })
          .select('id')
          .single()
    setBusy(false)
    if (res.error || !res.data) return fail()
    const saved = {
      ...draft.block,
      sets: draft.block.sets.map((s, i) => (i === draft.idx ? { ...s, id: res.data.id as string } : s)),
    }
    setBlocks(bs =>
      bs.some(b => b.exercise_order === saved.exercise_order)
        ? bs.map(b => (b.exercise_order === saved.exercise_order ? saved : b))
        : [...bs, saved]
    )
    setDraft(null)
    router.refresh()
  }

  const deleteDraft = async () => {
    if (!draft || busy) return
    const set = draft.block.sets[draft.idx]
    if (set.id) {
      setBusy(true)
      const { error: err } = await supabase.from('workout_sets').delete().eq('id', set.id)
      setBusy(false)
      if (err) return fail()
      setBlocks(bs =>
        bs
          .map(b => ({ ...b, sets: b.sets.filter(s => s.id !== set.id) }))
          .filter(b => b.sets.length > 0)
      )
      router.refresh()
    }
    setDraft(null)
  }

  const saveName = async () => {
    const next = name.trim()
    if (next === savedName) return
    const { error: err } = await supabase
      .from('workouts')
      .update({ name: next || null })
      .eq('id', workout.id)
    if (err) return fail()
    setSavedName(next)
    router.refresh()
  }

  const deleteWorkout = async () => {
    setBusy(true)
    const { error: err } = await supabase.from('workouts').delete().eq('id', workout.id)
    if (err) {
      setBusy(false)
      return fail()
    }
    router.push('/history')
    router.refresh()
  }

  if (showPicker) {
    return (
      <ExercisePicker
        onSelect={addExercise}
        onClose={() => setShowPicker(false)}
        excludeWorkoutId={workout.id}
      />
    )
  }

  return (
    <div className="min-h-screen bg-bg pb-16">
      <header className="sticky top-0 z-[8] px-2 pb-1 flex items-center justify-between bg-bg pt-[calc(env(safe-area-inset-top,0px)+0.5rem)]">
        <button onClick={back} aria-label="Geri" className={iconBtn}>
          <ArrowLeft size={22} />
        </button>
        <button
          onClick={() => {
            setError('')
            setShowMenu(true)
          }}
          aria-label="Antrenman seçenekleri"
          className={iconBtn}
        >
          <Ellipsis size={22} />
        </button>
      </header>

      <div className="px-4">
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">
          {savedName || 'Antrenman'}
        </h1>
        <p className="mt-1 text-[14.5px] text-fg-tertiary tnum">
          {formatDate(workout.started_at)}
          <br />
          {formatMinutes(workout.started_at, workout.finished_at)}, {working.length} set,{' '}
          {tons.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ton
        </p>

        {blocks.map(b => (
          <section key={b.exercise_order} className="mt-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{b.exercise.name}</h2>
              <button
                onClick={() => openNew(b)}
                aria-label={`${b.exercise.name} için set ekle`}
                className="h-10 px-2 -mr-2 rounded-[11px] inline-flex items-center gap-1 text-[14px] font-medium text-fg-tertiary active:bg-surface-3"
              >
                <Plus size={14} /> Set
              </button>
            </div>
            <ul>
              {rowsOf(b.sets).map(({ set, idx, nth }) => (
                <li key={set.id}>
                  <button
                    onClick={() => {
                      setError('')
                      setDraft({ block: b, idx })
                    }}
                    className="w-full h-11 -mx-2 px-2 box-content rounded-[11px] grid grid-cols-[84px_1fr_auto] items-center text-left tnum active:bg-surface-3"
                  >
                    <span className="text-[14px] text-fg-tertiary">
                      {isWarmup(set) ? `Isınma ${nth}` : `Set ${nth}`}
                    </span>
                    <span
                      className={
                        isWarmup(set) ? 'text-[16px] text-fg-tertiary' : 'text-[16px] font-semibold'
                      }
                    >
                      {num(set.weight_kg)} {set.weight_unit} × {set.reps}
                    </span>
                    {!isWarmup(set) && (
                      <span className="text-[14px] text-fg-tertiary">RIR {set.rir}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {blocks.length > 0 && (
          <p className="mt-6 text-[13.5px] text-fg-tertiary">Düzeltmek için bir sete dokun.</p>
        )}
      </div>

      {draft && (
        <Sheet title={draft.block.exercise.name} onClose={() => setDraft(null)}>
          <EntryPad
            block={draft.block}
            setIdx={draft.idx}
            picked
            submitLabel={busy ? 'Kaydediliyor…' : 'Kaydet'}
            onUpdate={patch =>
              setDraft(d =>
                d && {
                  ...d,
                  block: {
                    ...d.block,
                    sets: d.block.sets.map((s, i) => (i === d.idx ? { ...s, ...patch } : s)),
                  },
                }
              )
            }
            onComplete={saveDraft}
            onDelete={deleteDraft}
          />
          {error && (
            <p role="alert" className="text-[14px] text-red-400">
              {error}
            </p>
          )}
        </Sheet>
      )}

      {showMenu && (
        <Sheet
          title="Antrenman"
          onClose={() => {
            setShowMenu(false)
            setConfirm(false)
            saveName()
          }}
        >
          <label className="flex flex-col gap-1.5 text-[13px] text-fg-tertiary">
            Ad
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              onBlur={saveName}
              placeholder="Antrenman"
              className="h-12 px-4 rounded-[14px] bg-surface-3 text-fg font-medium outline-none focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)]"
            />
          </label>
          <Button
            size="lg"
            variant="secondary"
            onClick={() => {
              setShowMenu(false)
              setShowPicker(true)
            }}
          >
            <Plus size={16} /> Hareket ekle
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={() => downloadWorkoutCsv(workout.id, savedName || null)}
          >
            <Download size={16} /> Tablo olarak indir
          </Button>
          <Button
            size="lg"
            variant={confirm ? 'danger' : 'secondary'}
            className={confirm ? undefined : 'text-red-400'}
            disabled={busy}
            onClick={() => (confirm ? deleteWorkout() : setConfirm(true))}
          >
            <Trash2 size={16} /> {confirm ? 'Emin misin? Kalıcı olarak sil' : 'Antrenmanı sil'}
          </Button>
          {error && (
            <p role="alert" className="text-[14px] text-red-400">
              {error}
            </p>
          )}
        </Sheet>
      )}
    </div>
  )
}
