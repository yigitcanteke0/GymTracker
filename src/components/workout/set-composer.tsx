'use client'

import { Check } from 'lucide-react'
import type { ActiveExercise, ActiveSet } from '@/types'
import type { PreviousSet } from '@/lib/last-performance'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Button } from '@/components/ui/button'
import { Stepper } from '@/components/ui/stepper'
import { RirRail } from '@/components/ui/rir-rail'
import { formatReps, formatRir } from '@/lib/program'
import { cn } from '@/lib/utils'

interface SetComposerProps {
  exerciseGroup: ActiveExercise
  setIdx: number
  previousSets?: PreviousSet[]
  resting: boolean
  restRemain: number
  onSkipRest: () => void
  onUpdate: (patch: Partial<ActiveSet>) => void
  onComplete: () => void
  onWarmup?: (done: number) => void
}

/**
 * Thumb-zone bottom composer. Holds KG stepper, Reps stepper + RIR rail row,
 * and the Complete CTA. Switches to an ambient breath-circle rest timer
 * when `resting === true`.
 */
export function SetComposer({
  exerciseGroup,
  setIdx,
  previousSets,
  resting,
  restRemain,
  onSkipRest,
  onUpdate,
  onComplete,
  onWarmup,
}: SetComposerProps) {
  const set = exerciseGroup.sets[setIdx]
  if (!set) return null

  const prev = previousSets?.[setIdx] ?? null
  const { target, warmups_done = 0 } = exerciseGroup
  const showWarmup =
    !!target && target.warmup_sets > 0 && !exerciseGroup.sets.some(s => s.completed)

  return (
    <div
      className="sticky bottom-0 z-10 bg-bg shadow-[0_-8px_24px_rgb(0_0_0_/_0.3)]"
      style={{ borderTop: '0.5px solid var(--color-border)' }}
    >
      {/* Ambient breath behind composer when resting */}
      {resting && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div
            className="absolute left-1/2 top-1/2 w-[600px] h-[600px] rounded-full animate-breathe"
            style={{
              background:
                'radial-gradient(circle, var(--color-accent-950) 0%, transparent 60%)',
              transform: 'translate(-50%, -50%)',
            }}
          />
        </div>
      )}

      <div className="relative px-3 pt-2.5 flex flex-col gap-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.875rem)]">
        {/* Top strip: program hedefi, rest timer OR set context */}
        {target ? (
          <div className="px-1 flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-[16px] leading-snug font-semibold text-fg tracking-[-0.01em] line-clamp-2">
                  {exerciseGroup.exercise.name}
                </div>
                <div className="mt-0.5 text-[13px] font-semibold text-accent-300 tnum truncate">
                  Set {setIdx + 1}/{exerciseGroup.sets.length} · {formatReps(target)} tekrar
                  {formatRir(target) && ` · ${formatRir(target)}`}
                </div>
              </div>
              {resting ? (
                <button
                  onClick={onSkipRest}
                  aria-label="Dinlenmeyi atla"
                  className="shrink-0 h-11 px-3 rounded-[14px] bg-surface-2 shadow-[inset_0_0_0_0.5px_var(--color-border)] text-right active:scale-[0.97] transition-transform"
                >
                  <span className="block text-[17px] leading-tight font-semibold text-fg tnum">
                    {Math.floor(restRemain / 60)}:{String(restRemain % 60).padStart(2, '0')}
                  </span>
                  <span className="block text-[10.5px] leading-tight text-fg-tertiary">
                    dinlen · atla
                  </span>
                </button>
              ) : prev ? (
                <div className="shrink-0 text-right tnum">
                  <div className="text-[10.5px] text-fg-tertiary">Geçen sefer</div>
                  <div className="text-[13px] font-semibold text-fg-secondary">
                    {prev.weight_kg} {prev.weight_unit} × {prev.reps}
                  </div>
                </div>
              ) : null}
            </div>
            {target.note && (
              <p className="text-[13px] leading-snug text-fg-secondary">{target.note}</p>
            )}
            {showWarmup && (
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-semibold text-fg-tertiary">Isınma</span>
                {Array.from({ length: target.warmup_sets }).map((_, i) => {
                  const on = i < warmups_done
                  return (
                    <button
                      key={i}
                      onClick={() => onWarmup?.(on && i === warmups_done - 1 ? i : i + 1)}
                      aria-pressed={on}
                      aria-label={`${i + 1}. ısınma seti`}
                      className={cn(
                        'h-9 min-w-[52px] px-3 rounded-[10px] text-[13px] font-bold inline-flex items-center justify-center transition-colors',
                        on
                          ? 'bg-success text-white'
                          : 'bg-surface-3 text-fg-secondary shadow-[inset_0_0_0_0.5px_var(--color-border)]'
                      )}
                    >
                      {on ? <Check size={14} strokeWidth={3} /> : i + 1}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        ) : resting ? (
          <div className="flex items-center justify-between px-1 pt-1">
            <div>
              <Eyebrow tone="accent">Dinlenme</Eyebrow>
              <div className="text-[24px] font-semibold text-fg tnum tracking-[-0.02em] mt-0.5">
                {Math.floor(restRemain / 60)}:{String(restRemain % 60).padStart(2, '0')}
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={onSkipRest}>
              Dinlenmeyi atla
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 px-0.5 min-w-0">
            <div className="w-1.5 h-1.5 rounded-full bg-accent-500 shadow-[0_0_8px_var(--color-accent-500)] animate-pulse-dot shrink-0" />
            <div className="flex-1 min-w-0 flex items-baseline gap-2 whitespace-nowrap overflow-hidden">
              <span className="text-[10px] font-bold tracking-[0.08em] uppercase text-fg-tertiary">
                Set {setIdx + 1}/{exerciseGroup.sets.length}
              </span>
              <span className="text-[12px] text-fg-tertiary truncate">
                {exerciseGroup.exercise.name}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 shrink-0">
              {prev ? (
                <span className="text-[11px] text-fg-tertiary tnum">
                  <span className="text-fg-quaternary">önceki </span>
                  {prev.weight_kg}
                  <span className="uppercase text-[9px] mx-0.5">
                    {prev.weight_unit}
                  </span>
                  ×{prev.reps}
                </span>
              ) : (
                <span className="text-[11px] text-fg-quaternary">—</span>
              )}
              {prev && (
                <button
                  onClick={() =>
                    onUpdate({
                      weight_kg: prev.weight_kg,
                      weight_unit: prev.weight_unit,
                      reps: prev.reps,
                      rir: prev.rir ?? 2,
                    })
                  }
                  className="px-2 h-[22px] rounded-md bg-accent-soft text-accent-300 text-[9.5px] font-bold tracking-[0.06em] uppercase whitespace-nowrap shadow-[inset_0_0_0_0.5px_var(--color-accent-border)] active:scale-95 transition-transform"
                >
                  Eşle
                </button>
              )}
            </div>
          </div>
        )}

        {/* Ağırlık */}
        <div className="flex flex-col gap-1">
          <div className="px-1 flex items-baseline justify-between">
            <Eyebrow>Ağırlık</Eyebrow>
            {/* Birim toggle — egzersizin varsayılanı kalır ama bu set için
                farklı bir birime geçilebilir (ör. aynı egzersizin bazı
                makineleri kg, bazıları lbs) */}
            <div className="inline-flex rounded-md bg-surface-3 p-0.5 shadow-[inset_0_0_0_0.5px_var(--color-border)]">
              {(['kg', 'lbs'] as const).map(u => (
                <button
                  key={u}
                  onClick={() => onUpdate({ weight_unit: u })}
                  className={cn(
                    'h-5 px-2 rounded text-[9.5px] font-bold uppercase tracking-[0.06em] transition-colors',
                    set.weight_unit === u
                      ? 'bg-accent-600 text-white'
                      : 'text-fg-tertiary hover:text-fg-secondary'
                  )}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <Stepper
            value={set.weight_kg}
            step={2.5}
            quickStep={5}
            unit={set.weight_unit}
            h={50}
            accent
            onChange={(v) => onUpdate({ weight_kg: v })}
          />
        </div>

        {/* Reps + RIR */}
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <div className="px-1">
              <Eyebrow>Tekrar</Eyebrow>
            </div>
            <Stepper
              value={set.reps}
              step={1}
              unit="rep"
              h={50}
              onChange={(v) => onUpdate({ reps: v })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <div className="px-1">
              <Eyebrow>RIR</Eyebrow>
            </div>
            <RirRail value={set.rir} onChange={(v) => onUpdate({ rir: v })} />
          </div>
        </div>

        {/* Complete CTA */}
        <Button variant="primary" size="lg" full onClick={onComplete} className="mt-0.5">
          <Check size={16} strokeWidth={2.5} />
          Set&apos;i Tamamla
        </Button>
      </div>
    </div>
  )
}
