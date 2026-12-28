'use client'

import { useState } from 'react'
import { X, Check } from 'lucide-react'
import { useData, write, type Change } from '@/lib/store'
import type { Exercise, MuscleGroup, Equipment, WeightUnit } from '@/types'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { KG_PER_LBS } from '@/lib/weight'
import { guessEquipment, guessMuscleGroup } from '@/lib/program'
import { newExercise } from '@/lib/new-exercise'
import { cn } from '@/lib/utils'

const EQUIPMENT: { value: Equipment; label: string }[] = [
  { value: 'barbell', label: 'Barbell' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'cable', label: 'Kablo' },
  { value: 'machine', label: 'Makine' },
  { value: 'bodyweight', label: 'Vücut ağırlığı' },
  { value: 'other', label: 'Diğer' },
]
const UNITS: { value: WeightUnit; label: string }[] = [
  { value: 'kg', label: 'kg' },
  { value: 'lbs', label: 'lbs' },
]

type PastAction = 'leave' | 'relabel' | 'convert'

interface AddExerciseModalProps {
  muscleGroups: MuscleGroup[]
  onClose: () => void
  onSaved: () => void
  /** Verilirse modal **edit** modunda açılır: alanlar dolu gelir, UPDATE atar. */
  exercise?: Exercise
}

export function AddExerciseModal({
  muscleGroups,
  onClose,
  onSaved,
  exercise,
}: AddExerciseModalProps) {
  const isEdit = !!exercise
  const originalUnit = exercise?.weight_unit ?? 'kg'

  const [name, setName] = useState(exercise?.name ?? '')
  // Elle seçilmediyse addan tahmin edilir
  const [pickedGroup, setMuscleGroupId] = useState<string | null>(
    exercise ? exercise.muscle_group_id ?? '' : null
  )
  const [pickedEquipment, setEquipment] = useState<Equipment | null>(exercise?.equipment ?? null)
  const named = name.trim().length > 2
  const muscleGroupId =
    pickedGroup ??
    (named ? muscleGroups.find(m => m.name === guessMuscleGroup(name))?.id ?? '' : '')
  const equipment = pickedEquipment ?? (named ? guessEquipment(name) : 'other')
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(originalUnit)
  const [error, setError] = useState('')

  // Geçmiş setlere ne yapılacağı (sadece edit modunda anlamlı)
  const data = useData()
  const pastSets = exercise ? data.sets.filter(s => s.exercise_id === exercise.id) : []
  const pastSetsCount = pastSets.length
  const [pastAction, setPastAction] = useState<PastAction>('leave')

  const unitChanged = isEdit && weightUnit !== originalUnit

  const handleSave = () => {
    const clean = name.trim()
    if (!clean) {
      setError('Bir ad yaz')
      return
    }
    if (data.exercises.some(e => e.user_id && e.name === clean && e.id !== exercise?.id)) {
      setError('Bu adda bir hareketin zaten var.')
      return
    }

    const values = {
      name: clean,
      muscle_group_id: muscleGroupId || null,
      equipment,
      weight_unit: weightUnit,
    }
    const changes: Change[] = [
      exercise
        ? { table: 'exercises', kind: 'update', id: exercise.id, values }
        : newExercise(data.userId, values),
    ]
    if (unitChanged && pastAction !== 'leave') {
      const factor = weightUnit === 'lbs' ? 1 / KG_PER_LBS : KG_PER_LBS
      for (const s of pastSets) {
        changes.push({
          table: 'workout_sets',
          kind: 'update',
          id: s.id,
          values: {
            weight_unit: weightUnit,
            // "relabel" sayıyı olduğu gibi bırakır
            ...(pastAction === 'convert' && {
              weight_kg: Math.round(s.weight_kg * factor * 10) / 10,
            }),
          },
        })
      }
    }
    write(...changes)
    onSaved()
  }

  return (
    <div className="fixed inset-0 z-[55] bg-black/50 backdrop-blur-sm flex items-end lg:items-center lg:justify-center animate-fade-in">
      <div className="w-full lg:max-w-lg bg-bg rounded-t-3xl lg:rounded-3xl shadow-[0_-12px_48px_rgb(0_0_0_/_0.5)] p-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] space-y-5 max-h-[92vh] overflow-y-auto animate-slide-up">
        {/* Drag handle */}
        <div className="flex justify-center pb-1 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-fg-quaternary/40" />
        </div>

        <div className="flex items-center justify-between">
          <h2 className="text-fg font-semibold text-[17px] tracking-[-0.01em]">
            {isEdit ? 'Hareketi düzenle' : 'Yeni hareket'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 rounded-lg bg-surface-2 text-fg-tertiary shadow-[inset_0_0_0_0.5px_var(--color-border)] flex items-center justify-center hover:text-fg transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Name */}
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-fg-tertiary">Ad</p>
          <input
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="ör. Bulgarian Split Squat"
            className="w-full bg-surface-2 text-fg rounded-[14px] px-4 h-12 outline-none shadow-[inset_0_0_0_0.5px_var(--color-border)] focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)] transition-shadow placeholder:text-fg-tertiary text-[14px] font-medium tracking-[-0.005em]"
          />
        </div>

        {/* Muscle group */}
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-fg-tertiary">Kas grubu</p>
          <div className="flex flex-wrap gap-1.5">
            {muscleGroups.map(mg => (
              <Chip
                key={mg.id}
                active={muscleGroupId === mg.id}
                onClick={() => setMuscleGroupId(mg.id === muscleGroupId ? '' : mg.id)}
              >
                {mg.name}
              </Chip>
            ))}
          </div>
        </div>

        {/* Equipment */}
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-fg-tertiary">Ekipman</p>
          <div className="flex flex-wrap gap-1.5">
            {EQUIPMENT.map(eq => (
              <Chip
                key={eq.value}
                active={(pickedEquipment !== null || named) && equipment === eq.value}
                onClick={() => setEquipment(eq.value)}
              >
                {eq.label}
              </Chip>
            ))}
          </div>
        </div>

        {/* Birim — Weight unit */}
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-fg-tertiary">Ağırlık birimi</p>
          <div className="flex gap-1.5">
            {UNITS.map(u => (
              <Chip
                key={u.value}
                active={weightUnit === u.value}
                onClick={() => setWeightUnit(u.value)}
              >
                {u.label}
              </Chip>
            ))}
          </div>
        </div>

        {/* Geçmiş setler için toplu eylem — sadece edit modunda + birim değiştiyse */}
        {isEdit && unitChanged && pastSetsCount > 0 && (
          <div className="space-y-2.5 p-3.5 rounded-[14px] bg-surface-dim shadow-[inset_0_0_0_0.5px_var(--color-border)]">
            <div className="flex items-baseline justify-between">
              <p className="text-[14px] font-medium text-fg-tertiary">Geçmiş setler</p>
              <span className="text-[11px] text-fg-tertiary tnum">
                {pastSetsCount} set · şu an {originalUnit.toUpperCase()}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <PastActionRow
                active={pastAction === 'leave'}
                title={`Eski birimde kalsın (${originalUnit.toUpperCase()})`}
                desc="Geçmiş veriye dokunma — yeni setler yeni birimi kullanır"
                onClick={() => setPastAction('leave')}
              />
              <PastActionRow
                active={pastAction === 'relabel'}
                title={`Sadece ${weightUnit.toUpperCase()} olarak etiketle`}
                desc="Sayılar aynı kalır, yalnızca birim değişir (yanlış birimde girdiysem)"
                onClick={() => setPastAction('relabel')}
              />
              <PastActionRow
                active={pastAction === 'convert'}
                title={`${weightUnit.toUpperCase()}'ye çevir`}
                desc={
                  weightUnit === 'lbs'
                    ? `Sayılar × ${(1 / KG_PER_LBS).toFixed(4)} ile dönüştürülür (gerçek fiziksel ağırlık aynı kalır)`
                    : `Sayılar × ${KG_PER_LBS.toFixed(4)} ile dönüştürülür (gerçek fiziksel ağırlık aynı kalır)`
                }
                onClick={() => setPastAction('convert')}
              />
            </div>
          </div>
        )}

        {error && (
          <p className="text-[13px] px-3 py-2 rounded-lg bg-danger/10 text-danger shadow-[inset_0_0_0_0.5px_rgb(220_38_38_/_0.3)]">
            {error}
          </p>
        )}

        <Button
          variant="primary"
          size="lg"
          full
          onClick={handleSave}
        >
          {isEdit ? 'Değişiklikleri kaydet' : 'Kaydet'}
        </Button>
      </div>
    </div>
  )
}

function PastActionRow({
  active,
  title,
  desc,
  onClick,
}: {
  active: boolean
  title: string
  desc: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-start gap-2.5 text-left p-2.5 rounded-[10px] transition-all',
        active
          ? 'bg-accent-soft shadow-[inset_0_0_0_1px_var(--color-accent-500)]'
          : 'bg-surface-2 shadow-[inset_0_0_0_0.5px_var(--color-border)] hover:bg-surface-3'
      )}
    >
      <div
        className={cn(
          'w-4 h-4 mt-0.5 rounded-full shrink-0 flex items-center justify-center',
          active
            ? 'bg-accent-600 text-white'
            : 'bg-transparent shadow-[inset_0_0_0_1.5px_var(--color-border-2)]'
        )}
      >
        {active && <Check size={10} strokeWidth={3} />}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className={cn(
            'text-[13px] font-semibold tracking-[-0.005em]',
            active ? 'text-accent-300' : 'text-fg'
          )}
        >
          {title}
        </p>
        <p className="text-[11.5px] text-fg-tertiary mt-0.5 leading-snug">{desc}</p>
      </div>
    </button>
  )
}
