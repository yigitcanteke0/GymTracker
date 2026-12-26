'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Copy, Link2, Plus, Settings2, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { unwrap, withRetry } from '@/lib/retry'
import {
  WEEKDAYS,
  WEEKDAYS_SHORT,
  cloneDay,
  fixSupersets,
  formatTarget,
  istanbulWeekday,
  newId,
  pickDay,
  sortDays,
} from '@/lib/program'
import { exerciseGlyph } from '@/lib/glyph-map'
import type { Exercise, MuscleGroup, Program, ProgramDay, ProgramExercise } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Chip } from '@/components/ui/chip'
import { Sheet } from '@/components/ui/sheet'
import { GlyphTile } from '@/components/glyphs/glyph'
import { ExercisePicker } from '@/components/workout/exercise-picker'
import { cn } from '@/lib/utils'
import { ItemSheet } from './item-sheet'
import { ImportSheet } from './import-sheet'
import { ProgramBoard } from './program-board'
import { AddExerciseModal } from '@/components/workout/add-exercise-modal'

const inputCls =
  'w-full h-12 bg-surface-2 text-fg rounded-[14px] px-4 shadow-[inset_0_0_0_0.5px_var(--color-border)] focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)] outline-none placeholder:text-fg-tertiary text-[16px] font-medium'

type SaveState = 'idle' | 'saving' | 'error'

interface Props {
  initialPrograms: Program[]
  initialExercises: Exercise[]
  muscleGroups: MuscleGroup[]
}

export function ProgramClient({ initialPrograms, initialExercises, muscleGroups }: Props) {
  const [supabase] = useState(createClient)
  const [programs, setPrograms] = useState(initialPrograms)
  const [exercises, setExercises] = useState(initialExercises)
  const [programId, setProgramId] = useState<string | null>(
    () => (initialPrograms.find(p => p.is_active) ?? initialPrograms[0])?.id ?? null
  )
  const program = programs.find(p => p.id === programId) ?? null
  const [dayId, setDayId] = useState<string | null>(() => {
    const p = initialPrograms.find(x => x.is_active) ?? initialPrograms[0]
    return p ? pickDay(p.days, istanbulWeekday(), new Set())?.id ?? null : null
  })
  const day = program?.days.find(d => d.id === dayId) ?? program?.days[0] ?? null

  const [itemId, setItemId] = useState<string | null>(null)
  const [picker, setPicker] = useState<{ replace: string | null } | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [showDay, setShowDay] = useState(false)
  const [showProgram, setShowProgram] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showNewExercise, setShowNewExercise] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('idle')

  // ── Otomatik kayıt: değişen programlar kısa bir beklemeyle tek seferde yazılır
  const dirty = useRef(new Map<string, Program>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const batch = [...dirty.current.values()]
    if (batch.length === 0) return
    dirty.current.clear()
    try {
      for (const p of batch) {
        await withRetry(
          () =>
            unwrap(
              supabase
                .from('programs')
                .update({
                  name: p.name,
                  days: p.days,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', p.id)
                .select('id')
                .single()
            ),
          { retries: 3 }
        )
      }
      if (dirty.current.size === 0) setSaveState('idle')
    } catch {
      // Daha yeni bir düzenleme yoksa bu sürümü sonraki denemeye bırak
      for (const p of batch) if (!dirty.current.has(p.id)) dirty.current.set(p.id, p)
      setSaveState('error')
    }
  }, [supabase])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('online', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('online', flush)
      flush()
    }
  }, [flush])

  // ── Geri alma: art arda gelen küçük değişiklikler (yazı, +/−) tek adım sayılır
  const undoStack = useRef<Program[]>([])
  const lastEdit = useRef(0)
  const [undoCount, setUndoCount] = useState(0)

  const undo = () => {
    const prev = undoStack.current.pop()
    if (!prev) return
    setUndoCount(undoStack.current.length)
    lastEdit.current = 0
    setProgramId(prev.id)
    apply(prev)
  }

  const edit = (next: Program) => {
    const before = programs.find(p => p.id === next.id)
    const now = Date.now()
    if (before && now - lastEdit.current > 700) {
      undoStack.current = [...undoStack.current.slice(-49), before]
      setUndoCount(undoStack.current.length)
    }
    lastEdit.current = now
    apply(next)
  }

  const apply = (next: Program) => {
    setPrograms(ps => ps.map(p => (p.id === next.id ? next : p)))
    dirty.current.set(next.id, next)
    setSaveState('saving')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(flush, 500)
  }
  const editDay = (patch: Partial<ProgramDay>) => {
    if (!program || !day) return
    const next = { ...day, ...patch }
    next.exercises = fixSupersets(next.exercises)
    const days = program.days.map(d => (d.id === day.id ? next : d))
    edit({ ...program, days: 'weekday' in patch ? sortDays(days) : days })
  }

  // ── Program işlemleri ─────────────────────────────────────────────
  const activate = async (id: string) => {
    setSaveState('saving')
    const off = await supabase
      .from('programs')
      .update({ is_active: false })
      .eq('is_active', true)
      .neq('id', id)
    const on = off.error
      ? off
      : await supabase.from('programs').update({ is_active: true }).eq('id', id)
    if (on.error) {
      setSaveState('error')
      return
    }
    setPrograms(ps => ps.map(p => ({ ...p, is_active: p.id === id })))
    setSaveState('idle')
  }

  /** Hata mesajı döner; başarılıysa null. */
  const createProgram = async (name: string, days: ProgramDay[]): Promise<string | null> => {
    const { data, error } = await supabase
      .from('programs')
      .insert({ name, days, is_active: false })
      .select()
      .single()
    if (error || !data) return 'Program kaydedilemedi. Bağlantını kontrol edip tekrar dene.'
    const created = data as Program
    setPrograms(ps => [...ps, created])
    setProgramId(created.id)
    setDayId(pickDay(days, istanbulWeekday(), new Set())?.id ?? null)
    await activate(created.id)
    return null
  }

  const createEmpty = async () => {
    const err = await createProgram('Yeni program', [
      { id: newId(), name: 'Gün 1', weekday: null, exercises: [] },
    ])
    if (err) setSaveState('error')
  }

  const deleteProgram = async () => {
    if (!program) return
    dirty.current.delete(program.id)
    undoStack.current = undoStack.current.filter(p => p.id !== program.id)
    setUndoCount(undoStack.current.length)
    const { error } = await supabase.from('programs').delete().eq('id', program.id)
    if (error) {
      setSaveState('error')
      return
    }
    const left = programs.filter(p => p.id !== program.id)
    setPrograms(left)
    setProgramId(left[0]?.id ?? null)
    setDayId(null)
    setShowProgram(false)
    setConfirmDelete(false)
    if (program.is_active && left[0]) activate(left[0].id)
  }

  // ── Gün / hareket işlemleri ───────────────────────────────────────
  const addDay = () => {
    if (!program) return
    const d: ProgramDay = {
      id: newId(),
      name: `Gün ${program.days.length + 1}`,
      weekday: null,
      exercises: [],
    }
    edit({ ...program, days: [...program.days, d] })
    setDayId(d.id)
  }

  const copyProgram = async () => {
    if (!program) return
    setShowProgram(false)
    const err = await createProgram(`${program.name} (kopya)`, program.days.map(cloneDay))
    if (err) setSaveState('error')
  }

  const onExerciseSaved = async () => {
    setShowNewExercise(false)
    const { data } = await supabase.from('exercises').select('*').order('name')
    if (data) setExercises(data as Exercise[])
  }

  const onPick = (ex: Exercise) => {
    if (!day) return
    setExercises(list => (list.some(e => e.id === ex.id) ? list : [...list, ex]))
    if (picker?.replace) {
      editDay({
        exercises: day.exercises.map(e =>
          e.id === picker.replace ? { ...e, exercise_id: ex.id, name: ex.name } : e
        ),
      })
    } else {
      const item: ProgramExercise = {
        id: newId(),
        exercise_id: ex.id,
        name: ex.name,
        warmup_sets: 0,
        sets: 3,
        reps_min: 8,
        reps_max: 10,
        rir_min: null,
        rir_max: null,
        superset_with_next: false,
      }
      editDay({ exercises: [...day.exercises, item] })
      setItemId(item.id)
    }
    setPicker(null)
  }

  // Seçili hareket başka bir güne taşınmış olabilir (masaüstü panosu)
  const itemIdx = day?.exercises.findIndex(e => e.id === itemId) ?? -1
  const item = itemIdx >= 0 ? day!.exercises[itemIdx] : null
  const nameOf = (e: ProgramExercise) =>
    exercises.find(x => x.id === e.exercise_id)?.name ?? e.name

  const move = (delta: number) => {
    if (!day) return
    const list = [...day.exercises]
    const [x] = list.splice(itemIdx, 1)
    list.splice(itemIdx + delta, 0, x)
    editDay({ exercises: list })
  }

  if (picker) {
    return <ExercisePicker onSelect={onPick} onClose={() => setPicker(null)} />
  }

  return (
    <>
    {program && (
      <ProgramBoard
        program={program}
        exercises={exercises}
        muscleGroups={muscleGroups}
        dayId={day?.id ?? null}
        itemId={itemId}
        saveState={saveState}
        canUndo={undoCount > 0}
        onSelectDay={setDayId}
        onSelectItem={setItemId}
        onEdit={edit}
        onUndo={undo}
        onRetry={flush}
        onAddDay={addDay}
        onActivate={() => activate(program.id)}
        onReplace={id => setPicker({ replace: id })}
        onSettings={() => setShowProgram(true)}
        onNewExercise={() => setShowNewExercise(true)}
      />
    )}
    <div className={cn(program ? 'lg:hidden' : 'lg:max-w-lg lg:mx-auto', "min-h-screen px-3.5 pb-32 flex flex-col gap-3 pt-[calc(env(safe-area-inset-top,0px)+1rem)]")}>
      <div className="flex items-center gap-2.5">
        <div className="flex-1 min-w-0">
          <h1 className="text-fg font-semibold text-[20px] tracking-[-0.015em] truncate">
            {program?.name ?? 'Programım'}
          </h1>
          <p
            role="status"
            className={cn(
              'text-[12px] h-4',
              saveState === 'error' ? 'text-red-400' : 'text-fg-tertiary'
            )}
          >
            {saveState === 'saving' && 'Kaydediliyor…'}
            {saveState === 'error' && (
              <button onClick={flush} className="underline">
                Kaydedilemedi, tekrar dene
              </button>
            )}
            {saveState === 'idle' && program && (program.is_active ? 'Aktif program' : 'Aktif değil')}
          </p>
        </div>
        {program && (
          <button
            onClick={() => setShowProgram(true)}
            aria-label="Program ayarları"
            className="w-11 h-11 rounded-[14px] bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_0.5px_var(--color-border)] flex items-center justify-center shrink-0"
          >
            <Settings2 size={18} />
          </button>
        )}
      </div>

      {!program ? (
        <Card padding={20} className="flex flex-col gap-4">
          <p className="text-fg-secondary text-[14.5px] leading-relaxed">
            Programını bir kez ekle; antrenmanda sıradaki hareket, set ve tekrar hedefi
            kendiliğinden gelsin.
          </p>
          <Button full size="lg" onClick={() => setShowImport(true)}>
            <ClipboardPaste size={16} /> Metinden ekle
          </Button>
          <Button full size="lg" variant="secondary" onClick={createEmpty}>
            <Plus size={16} /> Boş program oluştur
          </Button>
        </Card>
      ) : (
        <>
          {!program.is_active && (
            <Button variant="secondary" onClick={() => activate(program.id)}>
              Bu programı aktif yap
            </Button>
          )}

          <div className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-3.5 px-3.5 py-0.5">
            {program.days.map(d => (
              <Chip
                key={d.id}
                active={d.id === day?.id}
                onClick={() => setDayId(d.id)}
                className="h-10"
              >
                {d.weekday !== null ? WEEKDAYS_SHORT[d.weekday] : d.name}
              </Chip>
            ))}
            <Chip onClick={addDay} aria-label="Gün ekle" className="h-10">
              <Plus size={15} strokeWidth={2.5} />
            </Chip>
          </div>

          {day && (
            <>
              <button
                onClick={() => setShowDay(true)}
                className="flex items-center gap-3 px-1 pt-1 text-left min-h-[44px]"
              >
                <span className="flex-1 min-w-0">
                  <span className="block text-fg font-semibold text-[18px] tracking-[-0.015em] truncate">
                    {day.name}
                  </span>
                  <span className="block text-[12.5px] text-fg-tertiary">
                    {day.weekday !== null ? WEEKDAYS[day.weekday] : 'Güne bağlı değil'}
                  </span>
                </span>
                <span className="text-[13px] font-semibold text-accent-300">Günü düzenle</span>
              </button>

              <div className="flex flex-col gap-1.5">
                {day.exercises.map((e, i) => {
                  const linked =
                    e.superset_with_next || day.exercises[i - 1]?.superset_with_next
                  return (
                    <button
                      key={e.id}
                      onClick={() => setItemId(e.id)}
                      className="min-h-[60px] px-3 py-2 rounded-[14px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)] flex items-center gap-3 text-left transition-transform active:scale-[0.99]"
                    >
                      <GlyphTile name={exerciseGlyph(nameOf(e))} size={38} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[14.5px] font-semibold text-fg tracking-[-0.01em]">
                          {nameOf(e)}
                        </span>
                        <span className="block text-[12.5px] text-fg-tertiary tnum mt-px">
                          {formatTarget(e)}
                          {e.warmup_sets > 0 && ` · ${e.warmup_sets} ısınma`}
                        </span>
                      </span>
                      {linked && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-300 shrink-0">
                          <Link2 size={12} /> Süper set
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <Button variant="secondary" full onClick={() => setPicker({ replace: null })}>
                <Plus size={16} strokeWidth={2.5} /> Hareket ekle
              </Button>
            </>
          )}
        </>
      )}

      {item && day && (
        <ItemSheet
          item={item}
          name={nameOf(item)}
          isFirst={itemIdx === 0}
          isLast={itemIdx === day.exercises.length - 1}
          onChange={patch =>
            editDay({
              exercises: day.exercises.map(e => (e.id === item.id ? { ...e, ...patch } : e)),
            })
          }
          onMove={move}
          onReplace={() => setPicker({ replace: item.id })}
          onDelete={() => {
            editDay({ exercises: day.exercises.filter(e => e.id !== item.id) })
            setItemId(null)
          }}
          onClose={() => setItemId(null)}
        />
      )}

      {showDay && day && program && (
        <Sheet title="Günü düzenle" onClose={() => setShowDay(false)} mobileOnly>
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-fg-tertiary">
            Ad
            <input
              value={day.name}
              onChange={e => editDay({ name: e.target.value })}
              className={inputCls}
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-fg-tertiary">Haftanın günü</span>
            <div className="grid grid-cols-4 gap-1.5">
              {WEEKDAYS_SHORT.map((w, i) => (
                <Chip
                  key={w}
                  active={day.weekday === i}
                  onClick={() => editDay({ weekday: i })}
                  className="h-10"
                >
                  {w}
                </Chip>
              ))}
              <Chip
                active={day.weekday === null}
                onClick={() => editDay({ weekday: null })}
                className="h-10"
              >
                Yok
              </Chip>
            </div>
          </div>
          <Button
            variant="secondary"
            className="text-red-400"
            disabled={program.days.length === 1}
            onClick={() => {
              edit({ ...program, days: program.days.filter(d => d.id !== day.id) })
              setDayId(null)
              setShowDay(false)
            }}
          >
            <Trash2 size={15} /> Günü sil
          </Button>
        </Sheet>
      )}

    </div>

      {showNewExercise && (
        <AddExerciseModal
          muscleGroups={muscleGroups}
          onClose={() => setShowNewExercise(false)}
          onSaved={onExerciseSaved}
        />
      )}

      {showProgram && program && (
        <Sheet
          title="Program ayarları"
          onClose={() => {
            setShowProgram(false)
            setConfirmDelete(false)
          }}
        >
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-fg-tertiary">
            Program adı
            <input
              value={program.name}
              onChange={e => edit({ ...program, name: e.target.value })}
              className={inputCls}
            />
          </label>
          {programs.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-fg-tertiary">Programların</span>
              {programs.map(p => (
                <button
                  key={p.id}
                  onClick={() => {
                    setProgramId(p.id)
                    setDayId(null)
                    setConfirmDelete(false)
                  }}
                  className={cn(
                    'min-h-[46px] px-4 rounded-[14px] flex items-center justify-between gap-3 text-left text-[14px] font-semibold',
                    p.id === program.id
                      ? 'bg-accent-600 text-white'
                      : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_0.5px_var(--color-border)]'
                  )}
                >
                  <span className="truncate">{p.name}</span>
                  {p.is_active && <span className="text-[12px] opacity-80">Aktif</span>}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowProgram(false)
                setShowImport(true)
              }}
            >
              <ClipboardPaste size={15} /> Metinden ekle
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setShowProgram(false)
                createEmpty()
              }}
            >
              <Plus size={15} /> Boş program
            </Button>
            <Button variant="secondary" className="col-span-2" onClick={copyProgram}>
              <Copy size={15} /> Bu programın kopyasını oluştur
            </Button>
          </div>
          <Button
            variant={confirmDelete ? 'danger' : 'secondary'}
            className={confirmDelete ? undefined : 'text-red-400'}
            onClick={() => (confirmDelete ? deleteProgram() : setConfirmDelete(true))}
          >
            <Trash2 size={15} />
            {confirmDelete ? 'Emin misin? Kalıcı olarak sil' : 'Programı sil'}
          </Button>
          {confirmDelete && (
            <p className="text-[12.5px] text-fg-tertiary">
              Geçmiş antrenmanların silinmez, yalnızca program silinir.
            </p>
          )}
        </Sheet>
      )}

      {showImport && (
        <ImportSheet
          exercises={exercises}
          muscleGroups={muscleGroups}
          onExercisesCreated={list => setExercises(prev => [...prev, ...list])}
          onCreate={createProgram}
          onClose={() => setShowImport(false)}
        />
      )}
    </>
  )
}
