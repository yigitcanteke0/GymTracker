'use client'

import { ArrowLeftRight, Bell, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import type { ActiveExercise, ActiveSet } from '@/types'
import type { PreviousSet } from '@/lib/last-performance'
import { formatReps, formatRir, formatTarget, isDone, isWarmup, doneCount } from '@/lib/program'
import { HoldStepper } from '@/components/ui/hold-stepper'
import { cn } from '@/lib/utils'

export const num = (n: number) => String(n).replace('.', ',')
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Isınmalar önce; her set kendi türü içinde numaralanır. */
export function rowsOf(sets: ActiveSet[]) {
  const all = sets.map((set, idx) => ({ set, idx }))
  return [
    ...all.filter(r => isWarmup(r.set)).map((r, i) => ({ ...r, nth: i + 1 })),
    ...all.filter(r => !isWarmup(r.set)).map((r, i) => ({ ...r, nth: i + 1 })),
  ]
}

export function setLabel(sets: ActiveSet[], idx: number): string {
  const r = rowsOf(sets).find(x => x.idx === idx)
  if (!r) return 'Set'
  return isWarmup(r.set) ? `${r.nth}. ısınma` : `${r.nth}. set`
}

// ── Hareket ───────────────────────────────────────────────────────────
interface ExerciseFocusProps {
  block: ActiveExercise
  index: number
  total: number
  /** Dönüşümlü yapılan hareketin adı. */
  partner?: string
  previous?: PreviousSet[]
  activeIdx: number
  onSelect: (setIdx: number) => void
  onMove: (delta: -1 | 1) => void
  onAddSet: () => void
  onAddWarmup?: () => void
  onReplace?: () => void
}

/** Ekranın üst yarısı: yalnızca şu anki hareket ve setleri. */
export function ExerciseFocus({
  block,
  index,
  total,
  partner,
  previous,
  activeIdx,
  onSelect,
  onMove,
  onAddSet,
  onAddWarmup,
  onReplace,
}: ExerciseFocusProps) {
  const { target, exercise, sets } = block
  const arrow =
    'w-11 h-11 -my-1 rounded-[13px] flex items-center justify-center text-fg-secondary disabled:opacity-25 active:bg-surface-3 focus-visible:outline-2 focus-visible:outline-accent-400'

  return (
    <div className="px-4">
      <div className="flex items-start gap-1">
        <h1 className="flex-1 min-w-0 text-[24px] leading-[1.2] font-semibold tracking-[-0.02em]">
          {exercise.name}
        </h1>
        <div className="flex items-center shrink-0 -mr-2">
          <button className={arrow} disabled={index === 0} onClick={() => onMove(-1)} aria-label="Önceki hareket">
            <ChevronLeft size={22} />
          </button>
          <button className={arrow} disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Sonraki hareket">
            <ChevronRight size={22} />
          </button>
        </div>
      </div>
      {target && (
        <p className="mt-1 text-[15px] font-semibold text-accent-300 tnum">
          {target.sets} set, {formatReps(target)} tekrar
          {formatRir(target) && `, ${formatRir(target)}`}
        </p>
      )}
      {partner && (
        <p className="mt-0.5 text-[14px] text-fg-secondary">{partner} ile dönüşümlü</p>
      )}
      {target?.note && <p className="mt-0.5 text-[14px] text-fg-secondary">{target.note}</p>}
      <p className="mt-0.5 text-[14px] text-fg-tertiary tnum">
        {previous && previous.length > 0
          ? `Geçen sefer ${previous.map(p => `${num(p.weight_kg)}×${p.reps}`).join(', ')} ${previous[0].weight_unit}`
          : 'Bu hareketi ilk kez yapıyorsun'}
      </p>

      <ul className="mt-3">
        {rowsOf(sets).map(({ set, idx, nth }) => {
          const on = idx === activeIdx
          return (
            <li key={`${set.set_type}-${set.set_number}`}>
              <button
                onClick={() => onSelect(idx)}
                aria-current={on ? 'step' : undefined}
                className={cn(
                  'w-full h-11 px-3 rounded-[12px] grid grid-cols-[84px_1fr_24px] items-center text-left tnum transition-colors',
                  on && 'bg-surface-3'
                )}
              >
                <span
                  className={cn(
                    'text-[14px]',
                    on ? 'text-fg font-semibold' : 'text-fg-tertiary'
                  )}
                >
                  {isWarmup(set) ? `Isınma ${nth}` : `Set ${nth}`}
                </span>
                <span
                  className={cn(
                    'text-[16px]',
                    set.completed || on ? 'text-fg font-semibold' : 'text-fg-tertiary'
                  )}
                >
                  {num(set.weight_kg)} {set.weight_unit} × {set.reps}
                  {set.completed && !isWarmup(set) && (
                    <span className="ml-2 text-[13px] font-normal text-fg-tertiary">
                      RIR {set.rir}
                    </span>
                  )}
                </span>
                {set.completed ? (
                  <span className="w-6 h-6 rounded-full bg-success text-white flex items-center justify-center">
                    <Check size={14} strokeWidth={3} aria-label="Yapıldı" />
                  </span>
                ) : (
                  <span className="w-6 h-6 rounded-full shadow-[inset_0_0_0_1.5px_var(--color-border-2)]" />
                )}
              </button>
            </li>
          )
        })}
      </ul>

      <div className="mt-1 flex flex-wrap gap-x-1">
        <QuietButton onClick={onAddSet}>
          <Plus size={14} /> Set
        </QuietButton>
        {onAddWarmup && (
          <QuietButton onClick={onAddWarmup}>
            <Plus size={14} /> Isınma
          </QuietButton>
        )}
        {onReplace && (
          <QuietButton onClick={onReplace}>
            <ArrowLeftRight size={14} /> Hareketi değiştir
          </QuietButton>
        )}
      </div>
    </div>
  )
}

function QuietButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="h-10 px-3 rounded-[11px] inline-flex items-center gap-1.5 text-[14px] font-medium text-fg-tertiary active:bg-surface-3 focus-visible:outline-2 focus-visible:outline-accent-400"
    >
      {children}
    </button>
  )
}

// ── Dinlenme ──────────────────────────────────────────────────────────
export function RestBar({
  remain,
  onSkip,
  onEnableAlerts,
}: {
  remain: number
  onSkip: () => void
  /** Bildirim izni henüz verilmediyse. */
  onEnableAlerts?: () => void
}) {
  return (
    <div className="rounded-[14px] bg-accent-600 text-white">
      <div className="h-11 pl-4 pr-1 flex items-center justify-between">
        <span className="text-[15px] font-semibold tnum" role="timer">
          Dinlen {clock(remain)}
        </span>
        <button
          onClick={onSkip}
          aria-label="Dinlenmeyi atla"
          className="h-9 px-4 rounded-[11px] text-[14px] font-semibold active:bg-black/20"
        >
          Atla
        </button>
      </div>
      {onEnableAlerts && (
        <button
          onClick={onEnableAlerts}
          className="w-full h-11 px-4 border-t border-white/15 flex items-center gap-2 text-left text-[14px] font-medium active:bg-black/20 rounded-b-[14px]"
        >
          <Bell size={15} className="shrink-0" /> Uygulama kapalıyken de haber ver
        </button>
      )}
    </div>
  )
}

// ── Giriş paneli ──────────────────────────────────────────────────────
interface EntryPadProps {
  block: ActiveExercise
  setIdx: number
  /** Kullanıcı satıra dokunarak seçti: düzeltme seçenekleri görünür. */
  picked: boolean
  onUpdate: (patch: Partial<ActiveSet>) => void
  onComplete: () => void
  onDelete: () => void
  onCancel?: () => void
  submitLabel?: string
}

export function EntryPad({
  block,
  setIdx,
  picked,
  onUpdate,
  onComplete,
  onDelete,
  onCancel,
  submitLabel,
}: EntryPadProps) {
  const set = block.sets[setIdx]
  const warm = isWarmup(set)
  const label = setLabel(block.sets, setIdx)
  const key = `${block.exercise_order}-${set.set_number}`

  return (
    <div className="flex flex-col gap-2">
      {picked && (
        <div className="flex items-center justify-between pl-1 -mb-1">
          <span className="text-[14px] font-semibold">{label}</span>
          <span className="flex">
            <QuietButton onClick={() => onUpdate({ set_type: warm ? 'working' : 'warmup' })}>
              {warm ? 'Normal sete çevir' : 'Isınmaya çevir'}
            </QuietButton>
            <QuietButton onClick={onDelete}>
              <span className="text-red-400">Sil</span>
            </QuietButton>
            {onCancel && <QuietButton onClick={onCancel}>Vazgeç</QuietButton>}
          </span>
        </div>
      )}
      <HoldStepper
        key={`w-${key}`}
        label="Ağırlık"
        value={set.weight_kg}
        step={set.weight_unit === 'lbs' ? 5 : 2.5}
        max={9999}
        onChange={v => onUpdate({ weight_kg: v })}
        unit={
          <button
            type="button"
            onClick={() => onUpdate({ weight_unit: set.weight_unit === 'kg' ? 'lbs' : 'kg' })}
            aria-label={`Birim ${set.weight_unit}, değiştirmek için dokun`}
            className="py-3 pr-2 underline decoration-dotted underline-offset-4"
          >
            {set.weight_unit}
          </button>
        }
      />
      <HoldStepper
        key={`r-${key}`}
        label="Tekrar"
        value={set.reps}
        step={1}
        integer
        onChange={v => onUpdate({ reps: v })}
        unit="tekrar"
      />
      {!warm && (
        <div role="group" aria-label="RIR" className="flex items-center gap-1 h-11">
          <span className="w-[52px] pl-1 text-[14px] text-fg-tertiary">RIR</span>
          {[0, 1, 2, 3, 4, 5].map(r => (
            <button
              key={r}
              type="button"
              onClick={() => onUpdate({ rir: r })}
              aria-pressed={set.rir === r}
              className={cn(
                'flex-1 h-11 rounded-[12px] text-[16px] font-semibold tnum transition-colors',
                set.rir === r ? 'bg-fg text-bg' : 'text-fg-secondary active:bg-surface-3'
              )}
            >
              {r}
            </button>
          ))}
        </div>
      )}
      <PrimaryButton onClick={onComplete}>
        <Check size={19} strokeWidth={2.6} />
        {submitLabel ?? (set.completed ? 'Düzeltmeyi kaydet' : `${label}${warm ? 'yı' : 'i'} tamamla`)}
      </PrimaryButton>
    </div>
  )
}

export function PrimaryButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className="h-[60px] w-full rounded-[16px] bg-accent-600 text-white text-[17px] font-semibold tracking-[-0.01em] inline-flex items-center justify-center gap-2 shadow-[inset_0_1px_0_rgb(255_255_255_/_0.12)] transition-transform active:scale-[0.985] select-none focus-visible:outline-2 focus-visible:outline-accent-300"
    >
      {children}
    </button>
  )
}

// ── Tüm hareketler ────────────────────────────────────────────────────
export function WorkoutOutline({
  blocks,
  current,
  onSelect,
}: {
  blocks: ActiveExercise[]
  current: number
  onSelect: (i: number) => void
}) {
  return (
    <ul className="-mx-1.5">
      {blocks.map((b, i) => {
        const total = b.sets.filter(s => !isWarmup(s)).length
        const complete = total > 0 && isDone(b)
        return (
          <li key={b.exercise_order}>
            <button
              onClick={() => onSelect(i)}
              aria-current={i === current ? 'step' : undefined}
              className={cn(
                'w-full min-h-[54px] px-3 py-2 rounded-[13px] flex items-center gap-3 text-left',
                i === current && 'bg-surface-3'
              )}
            >
              <span className="flex-1 min-w-0">
                <span className={cn('block text-[15px] font-semibold', complete && 'text-fg-tertiary')}>
                  {b.exercise.name}
                </span>
                {b.target && (
                  <span className="block text-[13px] text-fg-tertiary tnum">
                    {formatTarget(b.target)}
                    {b.target.superset_with_next && ' · süper set'}
                  </span>
                )}
              </span>
              {complete ? (
                <span className="w-6 h-6 rounded-full bg-success text-white flex items-center justify-center">
                  <Check size={14} strokeWidth={3} aria-label="Tamamlandı" />
                </span>
              ) : (
                <span className="text-[14px] font-semibold text-fg-secondary tnum">
                  {doneCount(b)}/{total}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
