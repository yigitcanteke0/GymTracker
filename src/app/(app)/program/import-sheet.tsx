'use client'

import { useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  WEEKDAYS_SHORT,
  formatTarget,
  guessEquipment,
  guessMuscleGroup,
  matchExercise,
  parseProgramText,
  parsedToDays,
} from '@/lib/program'
import type { Exercise, MuscleGroup, ProgramDay } from '@/types'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'

const PLACEHOLDER = `PAZARTESİ: Push 1
1. Chest Press: 2x5-6, RIR 1 (2 ısınma)
2. Lateral Raise: 2x8-10, Failure

SALI: Pull 1
1. Lat Pulldown: 3x6-8, RIR 1`

interface ImportSheetProps {
  exercises: Exercise[]
  muscleGroups: MuscleGroup[]
  onExercisesCreated: (list: Exercise[]) => void
  onCreate: (name: string, days: ProgramDay[]) => Promise<string | null>
  onClose: () => void
}

export function ImportSheet({
  exercises,
  muscleGroups,
  onExercisesCreated,
  onCreate,
  onClose,
}: ImportSheetProps) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const parsed = useMemo(() => parseProgramText(text), [text])
  const newNames = useMemo(() => {
    const names = new Map<string, string>()
    for (const d of parsed.days)
      for (const e of d.exercises)
        if (!matchExercise(e.name, exercises)) names.set(e.name.toLowerCase(), e.name)
    return [...names.values()]
  }, [parsed, exercises])

  const save = async () => {
    setSaving(true)
    setError('')
    const supabase = createClient()
    let all = exercises
    if (newNames.length > 0) {
      const { data: { user } } = await supabase.auth.getUser()
      const { data, error: err } = await supabase
        .from('exercises')
        .insert(
          newNames.map(name => ({
            user_id: user?.id,
            name,
            equipment: guessEquipment(name),
            muscle_group_id:
              muscleGroups.find(m => m.name === guessMuscleGroup(name))?.id ?? null,
          }))
        )
        .select()
      if (err || !data) {
        setError('Hareketler kaydedilemedi. Bağlantını kontrol edip tekrar dene.')
        setSaving(false)
        return
      }
      onExercisesCreated(data as Exercise[])
      all = [...exercises, ...(data as Exercise[])]
    }
    const failed = await onCreate(
      parsed.name,
      parsedToDays(parsed, name => matchExercise(name, all)!)
    )
    setSaving(false)
    if (failed) setError(failed)
    else onClose()
  }

  return (
    <Sheet title="Metinden program ekle" onClose={onClose}>
      <p className="text-[13.5px] text-fg-tertiary leading-relaxed">
        Programı yapıştır. Her gün bir başlık, altında hareketler: set x tekrar, istersen RIR
        ve ısınma.
      </p>
      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={PLACEHOLDER}
        aria-label="Program metni"
        rows={8}
        className="w-full rounded-[14px] bg-surface-2 text-fg p-3.5 shadow-[inset_0_0_0_0.5px_var(--color-border)] focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)] outline-none placeholder:text-fg-quaternary leading-relaxed resize-none"
      />

      {text.trim() && parsed.days.length === 0 && (
        <p className="text-[13.5px] text-red-400">
          Hareket bulamadım. Satırlarda “3x8-10” gibi bir set x tekrar olmalı.
        </p>
      )}

      {parsed.days.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="text-[15px] font-semibold text-fg">{parsed.name}</p>
          {parsed.days.map((d, i) => (
            <div key={i}>
              <p className="text-[13.5px] font-semibold text-accent-300">
                {d.weekday !== null && `${WEEKDAYS_SHORT[d.weekday]} · `}
                {d.name}
              </p>
              {d.exercises.map((e, j) => {
                const m = matchExercise(e.name, exercises)
                return (
                  <p key={j} className="text-[13px] text-fg-secondary py-0.5 tnum">
                    {m?.name ?? e.name}{' '}
                    <span className="text-fg-tertiary">
                      {formatTarget(e)}
                      {e.warmup_sets > 0 && ` · ${e.warmup_sets} ısınma`}
                      {!m && ' · yeni hareket'}
                    </span>
                  </p>
                )
              })}
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-[13.5px] text-red-400">{error}</p>}
      <Button full size="lg" disabled={saving || parsed.days.length === 0} onClick={save}>
        {saving ? 'Kaydediliyor…' : 'Programı ekle'}
      </Button>
    </Sheet>
  )
}
