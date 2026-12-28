'use client'

import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, Trash2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { nf, setVolume, type SetRow, type TrainingData } from '@/lib/training'
import { formatDate, formatMinutes, formatShortDate, cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { HistoryExportButton } from './export-button'

const cell =
  'h-8 rounded-[8px] bg-surface-3 text-fg !text-[14px] tnum text-center outline-none focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)]'

/** Solda antrenman listesi, sağda seçilenin yerinde düzenlenebilen setleri. */
export function HistoryDesktop({ data }: { data: TrainingData }) {
  const [supabase] = useState(createClient)
  const [workouts, setWorkouts] = useState(data.workouts)
  const [sets, setSets] = useState(() => [...data.warmups, ...data.sets])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('w')
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL yalnızca istemcide okunur
    if (id) setSelected(id)
  }, [])

  const nameOf = useMemo(() => new Map(data.exercises.map(e => [e.id, e.name])), [data])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return workouts
      .map(w => {
        const own = sets.filter(s => s.workout_id === w.id)
        const working = own.filter(s => s.set_type !== 'warmup')
        return { w, own, count: working.length, tons: working.reduce((a, s) => a + setVolume(s), 0) / 1000 }
      })
      .filter(
        ({ w, own }) =>
          !q ||
          (w.name ?? '').toLowerCase().includes(q) ||
          own.some(s => nameOf.get(s.exercise_id)?.toLowerCase().includes(q))
      )
  }, [workouts, sets, query, nameOf])

  const current = rows.find(r => r.w.id === selected) ?? rows[0] ?? null
  const groups = useMemo(() => {
    const m = new Map<number, SetRow[]>()
    for (const s of current?.own ?? []) m.set(s.exercise_order, [...(m.get(s.exercise_order) ?? []), s])
    // Isınmalar önce
    return [...m.values()].map(g => [
      ...g.filter(s => s.set_type === 'warmup'),
      ...g.filter(s => s.set_type !== 'warmup'),
    ])
  }, [current])

  const fail = () => setError('Değişiklik kaydedilemedi. Bağlantını kontrol edip tekrar dene.')

  const patchSet = async (s: SetRow, patch: Partial<SetRow>) => {
    setError('')
    setSets(all => all.map(x => (x.id === s.id ? { ...x, ...patch } : x)))
    const res = await supabase.from('workout_sets').update(patch).eq('id', s.id).select('id').single()
    if (res.error) {
      setSets(all => all.map(x => (x.id === s.id ? s : x)))
      fail()
    }
  }
  const removeSet = async (s: SetRow) => {
    setError('')
    setSets(all => all.filter(x => x.id !== s.id))
    const res = await supabase.from('workout_sets').delete().eq('id', s.id)
    if (res.error) {
      setSets(all => [...all, s].sort((a, b) => a.exercise_order - b.exercise_order || a.set_number - b.set_number))
      fail()
    }
  }
  const addSet = async (group: SetRow[]) => {
    setError('')
    const last = group[group.length - 1]
    const nextNumber = Math.max(...group.map(s => s.set_number)) + 1
    const { data: row, error: err } = await supabase
      .from('workout_sets')
      .insert({
        workout_id: last.workout_id,
        exercise_id: last.exercise_id,
        exercise_order: last.exercise_order,
        set_number: nextNumber,
        set_type: last.set_type,
        weight_kg: last.weight_kg,
        weight_unit: last.weight_unit,
        reps: last.reps,
        rir: last.rir,
        completed_at: current!.w.finished_at ?? current!.w.started_at,
      })
      .select('id')
      .single()
    if (err || !row) return fail()
    setSets(all =>
      [...all, { ...last, id: row.id as string, set_number: nextNumber }].sort(
        (a, b) => a.exercise_order - b.exercise_order || a.set_number - b.set_number
      )
    )
  }
  const rename = async (id: string, name: string) => {
    const before = workouts.find(w => w.id === id)
    if (!before || (before.name ?? '') === name) return
    setWorkouts(all => all.map(w => (w.id === id ? { ...w, name: name || null } : w)))
    const res = await supabase.from('workouts').update({ name: name || null }).eq('id', id)
    if (res.error) {
      setWorkouts(all => all.map(w => (w.id === id ? before : w)))
      fail()
    }
  }
  const removeWorkout = async (id: string) => {
    const res = await supabase.from('workouts').delete().eq('id', id)
    setConfirm(false)
    if (res.error) return fail()
    setWorkouts(all => all.filter(w => w.id !== id))
    setSelected(null)
  }

  return (
    <div className="hidden lg:flex gap-6 px-7 py-6 items-start">
      <div className="w-[420px] shrink-0 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Geçmiş</h1>
          <HistoryExportButton />
        </div>
        <div className="h-10 px-3 rounded-[11px] bg-surface-3 flex items-center gap-2">
          <Search size={15} className="text-fg-tertiary" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Antrenman veya hareket ara"
            aria-label="Antrenman veya hareket ara"
            className="flex-1 min-w-0 bg-transparent !text-[14px] outline-none placeholder:text-fg-tertiary"
          />
        </div>
        <div className="flex flex-col gap-0.5">
          {rows.map(({ w, count, tons }) => {
            const on = w.id === current?.w.id
            const sub = on ? 'text-white/80' : 'text-fg-tertiary'
            return (
              <button
                key={w.id}
                onClick={() => {
                  setSelected(w.id)
                  setConfirm(false)
                }}
                aria-pressed={on}
                className={cn(
                  'grid grid-cols-[1fr_64px_56px_52px] items-center gap-2 px-3 py-2.5 rounded-[11px] text-left text-[13.5px] tnum transition-colors focus-visible:outline-2 focus-visible:outline-accent-400',
                  on ? 'bg-accent-600' : 'hover:bg-surface-3'
                )}
              >
                <span className="font-semibold text-[14px] truncate">{w.name || 'Antrenman'}</span>
                <span className={sub}>{formatShortDate(w.started_at)}</span>
                <span className={cn(sub, 'text-right')}>{count} set</span>
                <span className={cn(sub, 'text-right')}>{nf(tons)} t</span>
              </button>
            )
          })}
          {rows.length === 0 && (
            <p className="px-3 py-2 text-[14px] text-fg-tertiary">
              {workouts.length === 0 ? 'Henüz antrenman yok.' : 'Eşleşen antrenman yok.'}
            </p>
          )}
        </div>
      </div>

      {current && (
        <div className="flex-1 min-w-0 max-w-[860px] flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <input
                key={current.w.id}
                defaultValue={current.w.name ?? ''}
                placeholder="Antrenman adı"
                aria-label="Antrenman adı"
                onBlur={e => rename(current.w.id, e.target.value.trim())}
                onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                className="w-full bg-transparent !text-[22px] font-semibold tracking-[-0.02em] outline-none rounded-md focus:bg-surface-3"
              />
              <p className="text-[14.5px] text-fg-tertiary tnum">
                {formatDate(current.w.started_at)}, {formatMinutes(current.w.started_at, current.w.finished_at)}{' '}
                sürdü. {current.count} set, {nf(current.tons)} ton.
              </p>
            </div>
            {confirm && (
              <Button size="sm" variant="secondary" onClick={() => setConfirm(false)}>
                Vazgeç
              </Button>
            )}
            <Button
              size="sm"
              variant={confirm ? 'danger' : 'secondary'}
              onClick={() => (confirm ? removeWorkout(current.w.id) : setConfirm(true))}
            >
              <Trash2 size={14} /> {confirm ? 'Kalıcı olarak sil' : 'Antrenmanı sil'}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-[13.5px] text-red-400">
              {error}
            </p>
          )}

          <div className="grid xl:grid-cols-2 gap-3 items-start">
            {groups.map(g => (
              <section
                key={g[0].exercise_order}
                className="rounded-[18px] bg-surface shadow-[inset_0_0_0_0.5px_var(--color-border)] p-4"
              >
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] mb-2">
                  {nameOf.get(g[0].exercise_id) ?? 'Silinmiş hareket'}
                </h2>
                <table className="w-full text-[13px] text-fg-tertiary tnum">
                  <thead>
                    <tr>
                      <th className="font-medium text-left w-7 pb-1">Set</th>
                      <th className="font-medium pb-1">Ağırlık</th>
                      <th className="font-medium pb-1">Tekrar</th>
                      <th className="font-medium pb-1 w-[60px]">RIR</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {g.map((s, i) => (
                      <tr key={s.id} className="group">
                        <td>
                          <button
                            onClick={() =>
                              patchSet(s, {
                                set_type: s.set_type === 'warmup' ? 'working' : 'warmup',
                              })
                            }
                            title={
                              s.set_type === 'warmup'
                                ? 'Isınma seti. Normal sete çevirmek için tıkla'
                                : 'Isınma setine çevirmek için tıkla'
                            }
                            className={cn(
                              'h-8 min-w-7 px-1 rounded-[8px] text-left hover:bg-surface-3 hover:text-fg',
                              s.set_type === 'warmup' && 'text-accent-300'
                            )}
                          >
                            {s.set_type === 'warmup'
                              ? 'Isı'
                              : g.slice(0, i + 1).filter(x => x.set_type !== 'warmup').length}
                          </button>
                        </td>
                        <td className="p-1">
                          <span className="flex items-center gap-1.5">
                            <NumberCell
                              value={s.weight_kg}
                              label={`${i + 1}. set ağırlık`}
                              max={9999}
                              onSave={v => patchSet(s, { weight_kg: v })}
                            />
                            <button
                              onClick={() =>
                                patchSet(s, { weight_unit: s.weight_unit === 'kg' ? 'lbs' : 'kg' })
                              }
                              title="Birimi değiştir (sayı aynı kalır)"
                              className="w-7 text-left hover:text-fg"
                            >
                              {s.weight_unit}
                            </button>
                          </span>
                        </td>
                        <td className="p-1">
                          <NumberCell
                            value={s.reps ?? 0}
                            label={`${i + 1}. set tekrar`}
                            integer
                            max={999}
                            onSave={v => patchSet(s, { reps: v })}
                          />
                        </td>
                        <td className="p-1">
                          <select
                            value={s.rir ?? ''}
                            onChange={e =>
                              patchSet(s, {
                                rir: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            aria-label={`${i + 1}. set RIR`}
                            className={cn(cell, 'w-full appearance-none [text-align-last:center] cursor-pointer [&>option]:bg-surface-elevated')}
                          >
                            <option value="">–</option>
                            {[0, 1, 2, 3, 4, 5].map(r => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <button
                            onClick={() => removeSet(s)}
                            aria-label={`${i + 1}. seti sil`}
                            title="Seti sil"
                            className="w-8 h-8 rounded-[8px] flex items-center justify-center opacity-40 group-hover:opacity-100 focus-visible:opacity-100 hover:text-red-400 hover:bg-surface-3"
                          >
                            <X size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button
                  onClick={() => addSet(g)}
                  className="mt-1 h-8 px-2 -ml-2 rounded-[8px] text-[13px] font-semibold text-fg-tertiary hover:text-fg hover:bg-surface-3 inline-flex items-center gap-1.5"
                >
                  <Plus size={13} /> Set ekle
                </button>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function NumberCell({
  value,
  label,
  integer,
  max,
  onSave,
}: {
  value: number
  label: string
  integer?: boolean
  max: number
  onSave: (v: number) => void
}) {
  return (
    <input
      // Kayıt geri alınırsa kutu da eski değere dönsün
      key={value}
      defaultValue={String(value).replace('.', ',')}
      inputMode="decimal"
      aria-label={label}
      onFocus={e => e.currentTarget.select()}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={e => {
        const raw = parseFloat(e.target.value.replace(',', '.'))
        const v = integer ? Math.round(raw) : Math.round(raw * 100) / 100
        if (!Number.isFinite(v) || v < 0 || v > max) {
          e.target.value = String(value).replace('.', ',')
        } else if (v !== value) {
          onSave(v)
        }
      }}
      className={cn(cell, 'w-full min-w-0 px-1')}
    />
  )
}
