'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ClipboardCopy,
  Copy,
  GripVertical,
  Plus,
  Search,
  Settings2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import type { Exercise, MuscleGroup, Program, ProgramDay, ProgramExercise } from '@/types'
import {
  WEEKDAYS,
  WEEKDAYS_SHORT,
  cloneDay,
  estimateMinutes,
  fixSupersets,
  formatTarget,
  moveItem,
  newId,
  programToText,
  sortDays,
} from '@/lib/program'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ItemFields } from './item-sheet'

const iconBtn =
  'w-9 h-9 rounded-[10px] flex items-center justify-center text-fg-tertiary hover:text-fg hover:bg-surface-3 transition-colors disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent-400'
const field =
  'bg-surface-3 text-fg rounded-[10px] shadow-[inset_0_0_0_0.5px_var(--color-border)] focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)] outline-none'
const panel = 'rounded-[18px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)]'

type Drag = { kind: 'item'; id: string } | { kind: 'exercise'; exercise: Exercise }
type Drop = { dayId: string; index: number }

interface ProgramBoardProps {
  program: Program
  exercises: Exercise[]
  muscleGroups: MuscleGroup[]
  dayId: string | null
  itemId: string | null
  saveState: 'idle' | 'saving' | 'error'
  canUndo: boolean
  onSelectDay: (id: string) => void
  onSelectItem: (id: string | null) => void
  onEdit: (p: Program) => void
  onUndo: () => void
  onRetry: () => void
  onAddDay: () => void
  onActivate: () => void
  onReplace: (itemId: string) => void
  onSettings: () => void
  onNewExercise: () => void
}

/** Geniş ekran: haftanın tamamı yan yana, sağda ayrıntı / özet / kütüphane. */
export function ProgramBoard(props: ProgramBoardProps) {
  const { program, exercises, muscleGroups, dayId, itemId, onEdit, onUndo } = props
  const [tab, setTab] = useState<'summary' | 'library'>('summary')
  const [drag, setDrag] = useState<Drag | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  const [copied, setCopied] = useState(false)

  const byId = useMemo(() => new Map(exercises.map(e => [e.id, e])), [exercises])
  const nameOf = (e: ProgramExercise) => byId.get(e.exercise_id)?.name ?? e.name

  const itemDay = program.days.find(d => d.exercises.some(e => e.id === itemId)) ?? null
  const itemIdx = itemDay?.exercises.findIndex(e => e.id === itemId) ?? -1
  const item = itemDay?.exercises[itemIdx] ?? null

  const setDays = (days: ProgramDay[]) => onEdit({ ...program, days })
  const setDay = (id: string, patch: Partial<ProgramDay>) => {
    const days = program.days.map(d => (d.id === id ? { ...d, ...patch } : d))
    setDays('weekday' in patch ? sortDays(days) : days)
  }

  const insertExercise = (ex: Exercise, dayId: string, index: number) => {
    const next: ProgramExercise = {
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
    // Önce sona ekle, sonra taşı: süper set bağları tek yerde yönetilsin
    const days = program.days.map(d =>
      d.id === dayId ? { ...d, exercises: [...d.exercises, next] } : d
    )
    setDays(moveItem(days, next.id, dayId, index))
    props.onSelectDay(dayId)
    props.onSelectItem(next.id)
  }

  const select = (day: ProgramDay, id: string | null) => {
    props.onSelectDay(day.id)
    props.onSelectItem(id)
  }

  const removeItem = () => {
    if (!item || !itemDay) return
    setDay(itemDay.id, {
      exercises: fixSupersets(
        itemDay.exercises
          .map((e, i) => (i === itemIdx - 1 ? { ...e, superset_with_next: false } : e))
          .filter(e => e.id !== item.id)
      ),
    })
    props.onSelectItem(null)
  }

  const onDropHere = () => {
    if (drag && drop) {
      if (drag.kind === 'item') {
        const days = moveItem(program.days, drag.id, drop.dayId, drop.index)
        if (days !== program.days) setDays(days)
        props.onSelectDay(drop.dayId)
      } else {
        insertExercise(drag.exercise, drop.dayId, drop.index)
      }
    }
    setDrag(null)
    setDrop(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!window.matchMedia('(min-width: 1024px)').matches) return
      const typing = (e.target as HTMLElement).closest('input, textarea, select')
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !typing) {
        e.preventDefault()
        onUndo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onUndo])

  const copyText = async () => {
    await navigator.clipboard.writeText(
      programToText({
        name: program.name,
        days: program.days.map(d => ({
          ...d,
          exercises: d.exercises.map(e => ({ ...e, name: nameOf(e) })),
        })),
      })
    )
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="hidden lg:flex flex-col min-h-screen px-7 py-6 gap-5">
      <header className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <input
            value={program.name}
            onChange={e => onEdit({ ...program, name: e.target.value })}
            aria-label="Program adı"
            className="w-full bg-transparent text-fg font-semibold !text-[24px] tracking-[-0.02em] outline-none rounded-md focus:bg-surface-3"
          />
          <p role="status" className="text-[13px] text-fg-tertiary h-5">
            {props.saveState === 'saving' && 'Kaydediliyor…'}
            {props.saveState === 'error' && (
              <button onClick={props.onRetry} className="text-red-400 underline">
                Kaydedilemedi, tekrar dene
              </button>
            )}
            {props.saveState === 'idle' &&
              (program.is_active
                ? 'Aktif program. Değişiklikler telefonuna da yansır.'
                : 'Aktif değil')}
          </p>
        </div>
        {!program.is_active && (
          <Button size="sm" onClick={props.onActivate}>
            Aktif yap
          </Button>
        )}
        <Button size="sm" variant="secondary" disabled={!props.canUndo} onClick={onUndo}>
          <Undo2 size={15} /> Geri al
        </Button>
        <Button size="sm" variant="secondary" onClick={copyText}>
          {copied ? <Check size={15} /> : <ClipboardCopy size={15} />}
          {copied ? 'Kopyalandı' : 'Metin olarak kopyala'}
        </Button>
        <Button size="sm" variant="secondary" onClick={props.onSettings}>
          <Settings2 size={15} /> Programlar
        </Button>
      </header>

      <div className="flex gap-5 items-start">
        <div className="flex-1 min-w-0 grid gap-3 grid-cols-[repeat(auto-fill,minmax(250px,1fr))] items-stretch">
          {program.days.map(day => {
            const sets = day.exercises.reduce((a, e) => a + e.sets, 0)
            const over = drop?.dayId === day.id
            return (
              <section
                key={day.id}
                aria-label={day.name}
                onDragOver={e => {
                  if (!drag) return
                  e.preventDefault()
                  // Satırların arasındaki boşluk ve boş alan: en yakın sıraya
                  const rows = [...e.currentTarget.querySelectorAll('[data-row]')]
                  const at = rows.findIndex(r => {
                    const b = r.getBoundingClientRect()
                    return e.clientY < b.top + b.height / 2
                  })
                  const index = at === -1 ? rows.length : at
                  if (!over || drop.index !== index) setDrop({ dayId: day.id, index })
                }}
                onDragLeave={e => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null)
                }}
                onDrop={e => {
                  e.preventDefault()
                  onDropHere()
                }}
                className={cn(
                  panel,
                  'group/day p-3 flex flex-col transition-shadow',
                  over && 'shadow-[inset_0_0_0_1.5px_var(--color-accent-400)]',
                  !over && tab === 'library' && dayId === day.id &&
                    'shadow-[inset_0_0_0_1px_var(--color-accent-500)]'
                )}
              >
                <div className="flex items-center gap-1 pl-1">
                  <input
                    value={day.name}
                    onFocus={() => props.onSelectDay(day.id)}
                    onChange={e => setDay(day.id, { name: e.target.value })}
                    aria-label="Gün adı"
                    className="flex-1 min-w-0 bg-transparent font-semibold !text-[16px] tracking-[-0.01em] outline-none rounded-md focus:bg-surface-3"
                  />
                  <button
                    onClick={() => {
                      const copy = { ...cloneDay(day), weekday: null, name: `${day.name} (kopya)` }
                      setDays([...program.days, copy])
                    }}
                    aria-label={`${day.name} gününü çoğalt`}
                    title="Günü çoğalt"
                    className={cn(iconBtn, 'w-7 h-7 opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100')}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    onClick={() => setDays(program.days.filter(d => d.id !== day.id))}
                    disabled={program.days.length === 1}
                    aria-label={`${day.name} gününü sil`}
                    title="Günü sil"
                    className={cn(iconBtn, 'w-7 h-7 opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100 hover:text-red-400')}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pl-1 mb-2 text-[12.5px] text-fg-tertiary tnum">
                  <select
                    value={day.weekday ?? ''}
                    onChange={e =>
                      setDay(day.id, {
                        weekday: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    aria-label={`${day.name} haftanın günü`}
                    className="bg-transparent !text-[12.5px] text-fg-secondary outline-none cursor-pointer -ml-1 rounded focus-visible:outline-2 focus-visible:outline-accent-400 [&>option]:bg-surface-elevated"
                  >
                    {WEEKDAYS.map((w, i) => (
                      <option key={w} value={i}>
                        {w}
                      </option>
                    ))}
                    <option value="">Gün yok</option>
                  </select>
                  <span title="Set başına 40 sn ve dinlenmelerle tahmin edilir">
                    {sets} set, ~{estimateMinutes(day)} dk
                  </span>
                </div>

                <div className="flex-1 flex flex-col">
                  {day.exercises.map((e, i) => {
                    const on = e.id === itemId
                    const linkedUp = i > 0 && day.exercises[i - 1].superset_with_next
                    return (
                      <div key={e.id} data-row className="relative py-[2px]">
                        {over && drop.index === i && <DropLine />}
                        <button
                          draggable
                          onDragStart={ev => {
                            ev.dataTransfer.effectAllowed = 'move'
                            ev.dataTransfer.setData('text/plain', nameOf(e))
                            setDrag({ kind: 'item', id: e.id })
                          }}
                          onDragEnd={() => {
                            setDrag(null)
                            setDrop(null)
                          }}
                          onClick={() => select(day, on ? null : e.id)}
                          aria-pressed={on}
                          className={cn(
                            'group/row relative w-full rounded-[11px] pl-2 pr-1 py-2 flex items-center gap-1 text-left cursor-grab active:cursor-grabbing transition-colors focus-visible:outline-2 focus-visible:outline-accent-400',
                            on ? 'bg-accent-600' : 'hover:bg-surface-3',
                            drag?.kind === 'item' && drag.id === e.id && 'opacity-40'
                          )}
                        >
                          {(e.superset_with_next || linkedUp) && (
                            <span
                              aria-hidden
                              className={cn(
                                'absolute left-0 w-[3px] bg-accent-400',
                                e.superset_with_next && !linkedUp && 'top-2 -bottom-1 rounded-t-full',
                                linkedUp && !e.superset_with_next && '-top-1 bottom-2 rounded-b-full',
                                linkedUp && e.superset_with_next && '-top-1 -bottom-1'
                              )}
                            />
                          )}
                          <span className="flex-1 min-w-0">
                            <span className="block text-[13.5px] leading-snug font-semibold">
                              {nameOf(e)}
                            </span>
                            <span
                              className={cn(
                                'block text-[12px] tnum',
                                on ? 'text-white/80' : 'text-fg-tertiary'
                              )}
                            >
                              {formatTarget(e)}
                              {e.warmup_sets > 0 && ` · ${e.warmup_sets} ısınma`}
                              {e.superset_with_next && ' · süper set'}
                            </span>
                            {e.note && (
                              <span
                                className={cn(
                                  'block text-[12px] truncate',
                                  on ? 'text-white/80' : 'text-accent-300'
                                )}
                              >
                                {e.note}
                              </span>
                            )}
                          </span>
                          <GripVertical
                            size={14}
                            aria-hidden
                            className="shrink-0 opacity-0 group-hover/row:opacity-50"
                          />
                        </button>
                      </div>
                    )
                  })}
                  {over && drop.index === day.exercises.length && (
                    <div className="relative h-0">
                      <DropLine />
                    </div>
                  )}
                  <button
                    onClick={() => {
                      select(day, null)
                      setTab('library')
                    }}
                    className="mt-1 h-9 rounded-[11px] flex items-center justify-center gap-1.5 text-[13px] font-semibold text-fg-tertiary hover:text-fg hover:bg-surface-3 transition-colors focus-visible:outline-2 focus-visible:outline-accent-400"
                  >
                    <Plus size={14} /> Hareket ekle
                  </button>
                </div>
              </section>
            )
          })}
          <button
            onClick={props.onAddDay}
            className="min-h-[120px] rounded-[18px] border border-dashed border-border-2 text-fg-tertiary hover:text-fg hover:bg-surface-dim text-[14px] font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent-400"
          >
            <Plus size={16} /> Gün ekle
          </button>
        </div>

        <aside
          className={cn(
            panel,
            'w-[348px] shrink-0 sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto p-4 flex flex-col gap-4'
          )}
        >
          {item && itemDay ? (
            <>
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <h2 className="text-[17px] leading-snug font-semibold tracking-[-0.01em]">
                    {nameOf(item)}
                  </h2>
                  <p className="text-[12.5px] text-fg-tertiary">
                    {byId.get(item.exercise_id)
                      ? muscleGroups.find(
                          m => m.id === byId.get(item.exercise_id)!.muscle_group_id
                        )?.name ?? 'Kas grubu seçilmemiş'
                      : 'Bu hareket kütüphaneden silinmiş, değiştir'}
                  </p>
                </div>
                <button
                  onClick={() => props.onSelectItem(null)}
                  aria-label="Paneli kapat"
                  className={iconBtn}
                >
                  <X size={17} />
                </button>
              </div>
              <ItemFields
                item={item}
                isLast={itemIdx === itemDay.exercises.length - 1}
                onChange={patch =>
                  setDay(itemDay.id, {
                    exercises: itemDay.exercises.map(e =>
                      e.id === item.id ? { ...e, ...patch } : e
                    ),
                  })
                }
              />
              <label className="flex items-center gap-3 text-[13px] font-semibold text-fg-tertiary">
                Gün
                <select
                  value={itemDay.id}
                  onChange={e => {
                    const to = program.days.find(d => d.id === e.target.value)!
                    setDays(moveItem(program.days, item.id, to.id, to.exercises.length))
                    props.onSelectDay(to.id)
                  }}
                  className={cn(field, 'flex-1 h-10 px-3 !text-[14px] [&>option]:bg-surface-elevated')}
                >
                  {program.days.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.weekday !== null ? `${WEEKDAYS_SHORT[d.weekday]}, ` : ''}
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center justify-between">
                <button
                  className={iconBtn}
                  disabled={itemIdx === 0}
                  onClick={() => setDays(moveItem(program.days, item.id, itemDay.id, itemIdx - 1))}
                  aria-label="Yukarı taşı"
                  title="Yukarı taşı"
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  className={iconBtn}
                  disabled={itemIdx === itemDay.exercises.length - 1}
                  onClick={() => setDays(moveItem(program.days, item.id, itemDay.id, itemIdx + 2))}
                  aria-label="Aşağı taşı"
                  title="Aşağı taşı"
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  className={iconBtn}
                  onClick={() => {
                    const copy = { ...item, id: newId(), superset_with_next: false }
                    const days = program.days.map(d =>
                      d.id === itemDay.id ? { ...d, exercises: [...d.exercises, copy] } : d
                    )
                    setDays(days)
                    props.onSelectItem(copy.id)
                  }}
                  aria-label="Çoğalt"
                  title="Çoğalt"
                >
                  <Copy size={15} />
                </button>
                <Button size="sm" variant="secondary" onClick={() => props.onReplace(item.id)}>
                  <ArrowLeftRight size={14} /> Değiştir
                </Button>
                <Button size="sm" variant="secondary" className="text-red-400" onClick={removeItem}>
                  <Trash2 size={14} /> Kaldır
                </Button>
              </div>
            </>
          ) : (
            <>
              <div role="tablist" className="grid grid-cols-2 p-1 rounded-[12px] bg-surface-3">
                {(
                  [
                    ['summary', 'Haftalık dağılım'],
                    ['library', 'Hareketler'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={cn(
                      'h-8 rounded-[9px] text-[13px] font-semibold transition-colors',
                      tab === id ? 'bg-fg text-bg' : 'text-fg-secondary hover:text-fg'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {tab === 'summary' ? (
                <MuscleMatrix program={program} byId={byId} muscleGroups={muscleGroups} />
              ) : (
                <Library
                  exercises={exercises}
                  muscleGroups={muscleGroups}
                  days={program.days}
                  dayId={dayId ?? program.days[0].id}
                  onSelectDay={props.onSelectDay}
                  onNew={props.onNewExercise}
                  onAdd={ex => {
                    const d = program.days.find(x => x.id === dayId) ?? program.days[0]
                    insertExercise(ex, d.id, d.exercises.length)
                    // Art arda ekleyebilmek için kütüphanede kal
                    props.onSelectItem(null)
                  }}
                  onDragStart={exercise => setDrag({ kind: 'exercise', exercise })}
                  onDragEnd={() => {
                    setDrag(null)
                    setDrop(null)
                  }}
                />
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

function DropLine() {
  return (
    <span
      aria-hidden
      className="absolute inset-x-1 -top-px h-[3px] rounded-full bg-accent-300 pointer-events-none z-10"
    />
  )
}

/** Kas grubu × gün: haftalık çalışma setlerinin dağılımı. */
function MuscleMatrix({
  program,
  byId,
  muscleGroups,
}: {
  program: Program
  byId: Map<string, Exercise>
  muscleGroups: MuscleGroup[]
}) {
  const rows = muscleGroups
    .map(m => {
      const cells = program.days.map(d =>
        d.exercises.reduce(
          (a, e) => (byId.get(e.exercise_id)?.muscle_group_id === m.id ? a + e.sets : a),
          0
        )
      )
      return { id: m.id, name: m.name, cells, total: cells.reduce((a, b) => a + b, 0) }
    })
    .sort((a, b) => b.total - a.total)
  const trained = rows.filter(r => r.total > 0)
  const missing = rows.filter(r => r.total === 0)
  const max = Math.max(1, ...rows.flatMap(r => r.cells))
  const total = rows.reduce((a, r) => a + r.total, 0)

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] leading-relaxed text-fg-tertiary">
        Haftada <span className="text-fg font-semibold tnum">{total} set</span>. Her hareket ana
        kas grubuna sayılır, ısınma dahil değildir.
      </p>
      <table className="w-full table-fixed text-[12.5px] tnum">
        <thead>
          <tr className="text-fg-tertiary">
            <th scope="col" className="w-[68px] text-left font-medium pb-1.5">
              Kas
            </th>
            {program.days.map(d => (
              <th key={d.id} scope="col" title={d.name} className="font-medium pb-1.5 truncate">
                {d.weekday !== null ? WEEKDAYS_SHORT[d.weekday] : '–'}
              </th>
            ))}
            <th scope="col" className="w-[38px] text-right font-medium pb-1.5">
              Set
            </th>
          </tr>
        </thead>
        <tbody>
          {trained.map(r => (
            <tr key={r.id}>
              <th scope="row" className="text-left font-semibold text-fg-secondary py-[2px]">
                {r.name}
              </th>
              {r.cells.map((n, i) => (
                <td key={program.days[i].id} className="p-[1.5px]">
                  <span
                    className={cn(
                      'h-7 rounded-[6px] flex items-center justify-center font-semibold',
                      n > 0 ? 'text-white' : 'bg-surface-3'
                    )}
                    style={
                      n > 0
                        ? {
                            background: `color-mix(in srgb, var(--color-heat) ${Math.round(35 + 65 * (n / max))}%, transparent)`,
                          }
                        : undefined
                    }
                  >
                    {n > 0 ? n : ''}
                  </span>
                </td>
              ))}
              <td className="text-right font-semibold text-[14px]">{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {missing.length > 0 && trained.length > 0 && (
        <p className="text-[13px] text-fg-tertiary">
          Doğrudan çalışılmayan: {missing.map(m => m.name).join(', ')}
        </p>
      )}
    </div>
  )
}

function Library({
  exercises,
  muscleGroups,
  days,
  dayId,
  onSelectDay,
  onAdd,
  onNew,
  onDragStart,
  onDragEnd,
}: {
  exercises: Exercise[]
  muscleGroups: MuscleGroup[]
  days: ProgramDay[]
  dayId: string
  onSelectDay: (id: string) => void
  onAdd: (e: Exercise) => void
  onNew: () => void
  onDragStart: (e: Exercise) => void
  onDragEnd: () => void
}) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const list = exercises.filter(
    e =>
      e.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (!group || e.muscle_group_id === group)
  )

  return (
    <div className="flex flex-col gap-3">
      <div className={cn(field, 'h-10 px-3 flex items-center gap-2')}>
        <Search size={15} className="text-fg-tertiary shrink-0" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Hareket ara"
          aria-label="Hareket ara"
          className="flex-1 min-w-0 bg-transparent !text-[14px] outline-none placeholder:text-fg-tertiary"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select
          value={group}
          onChange={e => setGroup(e.target.value)}
          aria-label="Kas grubu"
          className={cn(field, 'h-9 px-2.5 !text-[13px] [&>option]:bg-surface-elevated')}
        >
          <option value="">Tüm kaslar</option>
          {muscleGroups.map(m => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          value={dayId}
          onChange={e => onSelectDay(e.target.value)}
          aria-label="Eklenecek gün"
          className={cn(field, 'h-9 px-2.5 !text-[13px] [&>option]:bg-surface-elevated')}
        >
          {days.map(d => (
            <option key={d.id} value={d.id}>
              {d.name} gününe
            </option>
          ))}
        </select>
      </div>
      <p className="text-[12.5px] text-fg-tertiary">
        Bir güne sürükle ya da tıklayıp seçili güne ekle.
      </p>
      <div className="flex flex-col -mx-1.5">
        {list.map(e => (
          <button
            key={e.id}
            draggable
            onDragStart={ev => {
              ev.dataTransfer.effectAllowed = 'copyMove'
              ev.dataTransfer.setData('text/plain', e.name)
              onDragStart(e)
            }}
            onDragEnd={onDragEnd}
            onClick={() => onAdd(e)}
            className="group px-2 py-2 rounded-[10px] flex items-center gap-2 text-left hover:bg-surface-3 cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-accent-400"
          >
            <span className="flex-1 min-w-0 text-[13.5px] font-semibold truncate">{e.name}</span>
            <span className="text-[12px] text-fg-tertiary">
              {muscleGroups.find(m => m.id === e.muscle_group_id)?.name}
            </span>
            <Plus size={14} className="text-fg-tertiary group-hover:text-fg" />
          </button>
        ))}
        {list.length === 0 && (
          <p className="px-2 py-3 text-[13px] text-fg-tertiary">
            Bu aramayla eşleşen hareket yok.
          </p>
        )}
      </div>
      <Button size="sm" variant="secondary" onClick={onNew}>
        <Plus size={14} /> Yeni hareket oluştur
      </Button>
    </div>
  )
}
