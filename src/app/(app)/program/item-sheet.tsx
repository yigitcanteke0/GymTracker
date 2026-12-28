'use client'

import { useState } from 'react'
import { ArrowDown, ArrowLeftRight, ArrowUp, ChevronDown, Link2, Trash2 } from 'lucide-react'
import type { ProgramExercise } from '@/types'
import { DEFAULT_REST, formatRir } from '@/lib/program'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Sheet } from '@/components/ui/sheet'
import { Stepper } from '@/components/ui/stepper'
import { cn } from '@/lib/utils'

const RIR_OPTIONS: [number | null, number | null][] = [
  [null, null],
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 2],
  [2, 2],
  [2, 3],
  [3, 3],
]

const REST_OPTIONS = [60, 90, 120, 150, 180, 240]
const restLabel = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

interface ItemSheetProps {
  item: ProgramExercise
  name: string
  isFirst: boolean
  isLast: boolean
  onChange: (patch: Partial<ProgramExercise>) => void
  onMove: (delta: number) => void
  onReplace: () => void
  onDelete: () => void
  onClose: () => void
}

export function ItemSheet({
  item,
  name,
  isFirst,
  isLast,
  onChange,
  onMove,
  onReplace,
  onDelete,
  onClose,
}: ItemSheetProps) {
  const [more, setMore] = useState(false)
  const summary = [
    `Dinlenme ${restLabel(item.rest_sec ?? DEFAULT_REST)}`,
    item.note || 'not',
    item.superset_with_next ? 'süper set açık' : 'süper set',
    'sıra',
  ].join(', ')
  return (
    <Sheet title={name} onClose={onClose} mobileOnly>
      <MainFields item={item} onChange={onChange} />

      {more ? (
        <>
          <ExtraFields item={item} isLast={isLast} onChange={onChange} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={isFirst} onClick={() => onMove(-1)}>
              <ArrowUp size={16} /> Yukarı al
            </Button>
            <Button variant="secondary" disabled={isLast} onClick={() => onMove(1)}>
              <ArrowDown size={16} /> Aşağı al
            </Button>
          </div>
        </>
      ) : (
        <button
          onClick={() => setMore(true)}
          className="min-h-[52px] px-4 rounded-[14px] bg-surface-3 flex items-center gap-3 text-left"
        >
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-semibold">Diğer ayarlar</span>
            <span className="block text-[13px] text-fg-tertiary truncate tnum">{summary}</span>
          </span>
          <ChevronDown size={18} className="text-fg-tertiary shrink-0" />
        </button>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onReplace}>
          <ArrowLeftRight size={15} /> Değiştir
        </Button>
        <Button variant="secondary" className="text-red-400" onClick={onDelete}>
          <Trash2 size={15} /> Kaldır
        </Button>
      </div>
    </Sheet>
  )
}

/** Masaüstü ayrıntı sütunu: yer var, hepsi açık. */
export function ItemFields(props: Pick<ItemSheetProps, 'item' | 'isLast' | 'onChange'>) {
  return (
    <>
      <MainFields {...props} />
      <ExtraFields {...props} />
    </>
  )
}

function MainFields({ item, onChange }: Pick<ItemSheetProps, 'item' | 'onChange'>) {
  return (
    <>
      <div className="grid grid-cols-2 gap-x-2 gap-y-3">
        <Field label="Set">
          <Stepper
            value={item.sets}
            min={1}
            max={20}
            onChange={v => onChange({ sets: Math.round(v) })}
          />
        </Field>
        <Field label="Isınma seti">
          <Stepper
            value={item.warmup_sets}
            max={10}
            onChange={v => onChange({ warmup_sets: Math.round(v) })}
          />
        </Field>
        <Field label="En az tekrar">
          <Stepper
            value={item.reps_min}
            min={1}
            max={100}
            onChange={v => {
              const n = Math.round(v)
              onChange({ reps_min: n, reps_max: Math.max(n, item.reps_max) })
            }}
          />
        </Field>
        <Field label="En çok tekrar">
          <Stepper
            value={item.reps_max}
            min={1}
            max={100}
            onChange={v => {
              const n = Math.round(v)
              onChange({ reps_max: n, reps_min: Math.min(n, item.reps_min) })
            }}
          />
        </Field>
      </div>

      <Field label="RIR hedefi">
        <div className="flex flex-wrap gap-1.5">
          {RIR_OPTIONS.map(([lo, hi]) => (
            <Chip
              key={`${lo}-${hi}`}
              active={item.rir_min === lo && item.rir_max === hi}
              onClick={() => onChange({ rir_min: lo, rir_max: hi })}
              className="h-10"
            >
              {formatRir({ rir_min: lo, rir_max: hi }) || 'Yok'}
            </Chip>
          ))}
        </div>
      </Field>

    </>
  )
}

function ExtraFields({
  item,
  isLast,
  onChange,
}: Pick<ItemSheetProps, 'item' | 'isLast' | 'onChange'>) {
  return (
    <>
      <Field label="Dinlenme (dk)">
        <div className="flex flex-wrap gap-1.5">
          {REST_OPTIONS.map(r => (
            <Chip
              key={r}
              active={(item.rest_sec ?? DEFAULT_REST) === r}
              onClick={() => onChange({ rest_sec: r })}
              className="h-10 tnum"
            >
              {restLabel(r)}
            </Chip>
          ))}
        </div>
      </Field>

      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-fg-tertiary">Not</span>
        <input
          value={item.note ?? ''}
          onChange={e => onChange({ note: e.target.value })}
          maxLength={140}
          placeholder="Koltuk 4. delik, dar tutuş…"
          className="w-full h-11 bg-surface-3 text-fg rounded-[12px] px-3.5 shadow-[inset_0_0_0_0.5px_var(--color-border)] focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)] outline-none placeholder:text-fg-tertiary"
        />
      </label>

      {!isLast && (
        <button
          onClick={() => onChange({ superset_with_next: !item.superset_with_next })}
          aria-pressed={item.superset_with_next}
          className={cn(
            'min-h-[48px] px-4 rounded-[14px] flex items-center gap-2.5 text-[14px] font-semibold text-left transition-colors',
            item.superset_with_next
              ? 'bg-accent-600 text-white'
              : 'bg-surface-3 text-fg-secondary'
          )}
        >
          <Link2 size={16} />
          <span className="flex-1">Alttaki hareketle süper set</span>
          <span>{item.superset_with_next ? 'Açık' : 'Kapalı'}</span>
        </button>
      )}
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-fg-tertiary">{label}</span>
      {children}
    </div>
  )
}
