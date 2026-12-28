'use client'

import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { Plus, X, Check, ListChecks, CloudOff } from 'lucide-react'
import type { ActiveExercise, ActiveSet, Exercise, SetType } from '@/types'
import { navigate } from '@/lib/nav'
import { getState, useStore, write, type Change } from '@/lib/store'
import { activeWorkoutOf, blocksOf, trainingOf } from '@/lib/store/select'
import { lastPerformanceMap, type PreviousSet } from '@/lib/last-performance'
import { saveSnapshot, loadSnapshot, clearSnapshot } from '@/lib/active-workout-cache'
import {
  DEFAULT_REST,
  buildPlan,
  carryWeight,
  doneCount,
  isDone,
  isWarmup,
  mergePlan,
  nextSetIdx,
  nextStep,
  planBlock,
  resumeBlock,
} from '@/lib/program'
import { enableRestAlerts, startRest, stopRest, useCanAskAlerts, useRestRemain } from '@/lib/rest'
import { useOnline } from '@/hooks/use-online'
import { ExercisePicker } from '@/components/workout/exercise-picker'
import {
  EntryPad,
  ExerciseFocus,
  PrimaryButton,
  RestBar,
  WorkoutOutline,
  setLabel,
} from '@/components/workout/workout-focus'
import { Sheet } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { LongPressButton } from '@/components/ui/long-press-button'

export function ActiveWorkoutView() {
  const online = useOnline()
  const waiting = useStore().queue.length
  const startedAt = useRef(new Date().toISOString())
  /** Hangi program gününden başlatıldı (boş antrenmanda null). */
  const programRef = useRef<{ programId: string; dayId: string } | null>(null)
  const workoutIdRef = useRef<string | null>(null)
  const [workoutId, setWorkoutId] = useState<string | null>(null)
  /** Bitirildi ya da vazgeçildi; geciken taslak kaydı yazılmasın. */
  const closedRef = useRef(false)

  const [bootstrapped, setBootstrapped] = useState(false)
  const [workoutName, setWorkoutName] = useState('')
  const [exercises, setExercises] = useState<ActiveExercise[]>([])
  const [previousSetsMap, setPreviousSetsMap] = useState<Record<string, PreviousSet[]>>({})
  const [activeBlock, setActiveBlock] = useState(0)
  const [activeSetOverride, setActiveSetOverride] = useState<number | null>(null)
  const [showPicker, setShowPicker] = useState(false)
  /** Seçici, yeni eklemek yerine bu bloktaki hareketi değiştirsin. */
  const [replaceIdx, setReplaceIdx] = useState<number | null>(null)

  const [elapsed, setElapsed] = useState(0)
  const restRemain = useRestRemain()
  const canAskAlerts = useCanAskAlerts()
  const [showOutline, setShowOutline] = useState(false)

  /** Seti (gerekirse antrenmanla birlikte) kaydeder, kaydın kimliğini döner. */
  const saveSet = useCallback((block: ActiveExercise, set: ActiveSet, name: string): string => {
    const userId = getState().data!.userId
    const changes: Change[] = []
    let workoutId = workoutIdRef.current
    if (!workoutId) {
      workoutId = crypto.randomUUID()
      workoutIdRef.current = workoutId
      setWorkoutId(workoutId)
      changes.push({
        table: 'workouts',
        kind: 'insert',
        id: workoutId,
        values: {
          id: workoutId,
          user_id: userId,
          name: name || null,
          started_at: startedAt.current,
          finished_at: null,
          notes: null,
          created_at: new Date().toISOString(),
          program_id: programRef.current?.programId ?? null,
          program_day_id: programRef.current?.dayId ?? null,
        },
      })
    }
    const id = set.id ?? crypto.randomUUID()
    const values = {
      weight_kg: set.weight_kg,
      weight_unit: set.weight_unit,
      reps: set.reps,
      rir: isWarmup(set) ? null : set.rir,
      set_type: set.set_type,
    }
    changes.push(
      set.id
        ? { table: 'workout_sets', kind: 'update', id, values }
        : {
            table: 'workout_sets',
            kind: 'insert',
            id,
            values: {
              ...values,
              id,
              workout_id: workoutId,
              exercise_id: block.exercise.id,
              exercise_order: block.exercise_order,
              set_number: set.set_number,
              completed_at: new Date().toISOString(),
            },
          }
    )
    write(...changes)
    return id
  }, [])

  // ── Açılış: yerel veriden devam et ya da programı kur
  useEffect(() => {
    const { data } = getState()
    if (!data) return
    const active = activeWorkoutOf(data)
    const prevMap: Record<string, PreviousSet[]> = {}
    for (const [id, perf] of Object.entries(lastPerformanceMap(data.sets, active?.id))) {
      prevMap[id] = perf.sets
    }

    /** Program gününü hedefleriyle birlikte antrenman bloklarına çevirir. */
    const loadPlan = (dayId: string) => {
      for (const p of data.programs) {
        const day = p.days.find(d => d.id === dayId)
        if (day)
          return {
            programId: p.id,
            day,
            blocks: buildPlan(day, trainingOf(data).exercises, prevMap),
          }
      }
      return null
    }

    let blocks: ActiveExercise[] = []
    let name = ''
    const saved = loadSnapshot(data.userId)

    if (active) {
      workoutIdRef.current = active.id
      startedAt.current = active.started_at
      name = active.name ?? ''
      if (active.program_id && active.program_day_id) {
        programRef.current = { programId: active.program_id, dayId: active.program_day_id }
      }
      const byOrder = new Map(blocksOf(data, active.id).map(b => [b.exercise_order, b]))
      // Tamamlanmamış setler ve program hedefleri yalnızca yerel taslakta durur
      if (
        saved &&
        (saved.workoutId === active.id ||
          (!saved.workoutId && Date.parse(saved.startedAt) === Date.parse(active.started_at)))
      ) {
        for (const snapEx of saved.exercises) {
          const existing = byOrder.get(snapEx.exercise_order)
          const open = snapEx.sets.filter(
            s => !s.id && !existing?.sets.some(e => e.set_number === s.set_number)
          )
          if (existing) {
            existing.target = snapEx.target
            existing.sets = [...existing.sets, ...open].sort((a, b) => a.set_number - b.set_number)
          } else {
            byOrder.set(snapEx.exercise_order, { ...snapEx, sets: open })
          }
        }
      }
      blocks = [...byOrder.values()].sort((a, b) => a.exercise_order - b.exercise_order)
      // Yerel taslak yoksa (başka cihaz, temizlenmiş depolama) programın
      // kalanını yeniden kur
      if (active.program_day_id && !blocks.some(b => b.target)) {
        const plan = loadPlan(active.program_day_id)
        if (plan) blocks = mergePlan(blocks, plan.blocks, prevMap)
      }
    } else {
      const dayId = new URLSearchParams(window.location.search).get('day')
      const touched = saved?.exercises.some(e => e.sets.some(s => s.completed))
      // Kaydı oluşmuş bir taslak ya bitmiş ya silinmiştir. Hiç set yapılmamış
      // bir taslak yalnızca aynı gün yeniden açılıyorsa geri yüklenir.
      const snap =
        saved && !saved.workoutId && (touched || (saved.programDayId ?? null) === dayId)
          ? saved
          : null
      const plan = !snap && dayId ? loadPlan(dayId) : null
      if (plan) {
        programRef.current = { programId: plan.programId, dayId: plan.day.id }
        name = plan.day.name
        blocks = plan.blocks
      } else if (snap) {
        if (snap.programId && snap.programDayId) {
          programRef.current = { programId: snap.programId, dayId: snap.programDayId }
        }
        name = snap.workoutName
        startedAt.current = snap.startedAt
        blocks = snap.exercises
      }
    }

    // Eski sürümden kalan, kaydı oluşmamış tamamlanmış setler
    blocks = blocks.map(b => ({
      ...b,
      sets: b.sets.map(s =>
        s.completed && !s.id ? { ...s, id: saveSet(b, s, name) } : s
      ),
    }))

    /* eslint-disable react-hooks/set-state-in-effect -- taslak yalnızca istemcide okunur */
    setPreviousSetsMap(prevMap)
    setWorkoutId(workoutIdRef.current)
    setWorkoutName(name)
    setExercises(blocks)
    if (blocks.length > 0) {
      setActiveBlock(blocks.some(b => b.target) ? resumeBlock(blocks) : blocks.length - 1)
    }
    setBootstrapped(true)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [saveSet])

  // ── Clocks ────────────────────────────────────────────────────────
  useEffect(() => {
    const tick = () => {
      const start = new Date(startedAt.current).getTime()
      setElapsed(Math.floor((Date.now() - start) / 1000))
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [bootstrapped])

  // ── Tamamlanmamış setler ve hedefler için yerel taslak
  useEffect(() => {
    if (!bootstrapped) return
    const t = setTimeout(() => {
      if (closedRef.current) return
      saveSnapshot({
        workoutId: workoutIdRef.current,
        workoutName,
        startedAt: startedAt.current,
        exercises,
        programId: programRef.current?.programId ?? null,
        programDayId: programRef.current?.dayId ?? null,
        savedAt: Date.now(),
        userId: getState().data?.userId ?? null,
      })
    }, 200)
    return () => clearTimeout(t)
  }, [bootstrapped, workoutName, exercises])

  // ── Ad değişikliği
  useEffect(() => {
    const id = workoutIdRef.current
    if (!id || !bootstrapped) return
    const t = setTimeout(() => {
      const row = getState().data?.workouts.find(w => w.id === id)
      if (row && (row.name ?? '') !== workoutName) {
        write({ table: 'workouts', kind: 'update', id, values: { name: workoutName || null } })
      }
    }, 600)
    return () => clearTimeout(t)
  }, [workoutName, bootstrapped])

  const activeBlockData = exercises[activeBlock]
  const activeSetIdx = useMemo(() => {
    if (!activeBlockData) return -1
    if (activeSetOverride !== null && activeBlockData.sets[activeSetOverride]) {
      return activeSetOverride
    }
    return nextSetIdx(activeBlockData)
  }, [activeBlockData, activeSetOverride])

  const hasPlan = exercises.some(e => e.target)
  // Hareket değişince başlıktan başla
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [activeBlock])

  // ── Handlers ──────────────────────────────────────────────────────
  const handleSelectExercise = useCallback(
    (exercise: Exercise, previousSets?: PreviousSet[]) => {
      if (previousSets && previousSets.length > 0) {
        setPreviousSetsMap(prev => ({ ...prev, [exercise.id]: previousSets }))
      }
      const firstPrev = previousSets?.[0]

      if (replaceIdx !== null) {
        setExercises(prev =>
          prev.map((b, i) =>
            i === replaceIdx && b.target
              ? planBlock(b.target, b.exercise_order, exercise, previousSets)
              : b
          )
        )
        setActiveBlock(replaceIdx)
        setActiveSetOverride(null)
        setReplaceIdx(null)
        setShowPicker(false)
        return
      }

      setExercises(prev => {
        const order = Math.max(0, ...prev.map(b => b.exercise_order)) + 1
        const newExercise: ActiveExercise = {
          exercise,
          exercise_order: order,
          sets: [
            {
              exercise_order: order,
              set_number: 1,
              weight_kg: firstPrev?.weight_kg ?? 0,
              weight_unit: firstPrev?.weight_unit ?? exercise.weight_unit ?? 'kg',
              reps: firstPrev?.reps ?? 10,
              rir: firstPrev?.rir ?? 2,
              set_type: 'working' as SetType,
              completed: false,
            },
          ],
        }
        return [...prev, newExercise]
      })
      setActiveBlock(exercises.length)
      setActiveSetOverride(null)
      setShowPicker(false)
    },
    [exercises.length, replaceIdx]
  )

  const updateActiveSet = useCallback(
    (patch: Partial<ActiveSet>) => {
      setExercises(prev =>
        prev.map((e, bi) => {
          if (bi !== activeBlock) return e
          return {
            ...e,
            sets: e.sets.map((s, i) => (i === activeSetIdx ? { ...s, ...patch } : s)),
          }
        })
      )
    },
    [activeBlock, activeSetIdx]
  )

  const handleSetClick = useCallback((blockIdx: number, setIdx: number) => {
    setActiveBlock(blockIdx)
    setActiveSetOverride(setIdx)
  }, [])

  const handleDeleteSet = useCallback(
    (blockIdx: number, setIdx: number) => {
      const ex = exercises[blockIdx]
      const set = ex?.sets[setIdx]
      if (!ex || !set) return

      // Optimistic local remove
      setExercises(prev =>
        prev.map((e, bi) => {
          if (bi !== blockIdx) return e
          // set_number'lar kayıtla aynı kalmalı: yeniden numaralamak sonraki
          // set eklemede çakışma yaratır
          return { ...e, sets: e.sets.filter((_, si) => si !== setIdx) }
        })
      )
      if (activeSetOverride !== null && activeSetOverride === setIdx) {
        setActiveSetOverride(null)
      }

      if (set.id) write({ table: 'workout_sets', kind: 'delete', id: set.id })
    },
    [exercises, activeSetOverride]
  )

  const handleAddSet = useCallback((blockIdx: number, type: SetType = 'working') => {
    setExercises(prev =>
      prev.map((e, bi) => {
        if (bi !== blockIdx) return e
        const last =
          [...e.sets].reverse().find(s => s.set_type === type) ?? e.sets[e.sets.length - 1]
        return {
          ...e,
          sets: [
            ...e.sets,
            {
              exercise_order: e.exercise_order,
              set_number: Math.max(0, ...e.sets.map(s => s.set_number)) + 1,
              weight_kg: last?.weight_kg ?? 0,
              weight_unit: last?.weight_unit ?? e.exercise.weight_unit ?? 'kg',
              reps: last?.reps ?? 10,
              rir: last?.rir ?? 2,
              set_type: type,
              completed: false,
            },
          ],
        }
      })
    )
    setActiveSetOverride(null)
  }, [])

  const completeActiveSet = useCallback(() => {
    if (!activeBlockData || activeSetIdx < 0) return

    const set = activeBlockData.sets[activeSetIdx]
    if (!set) return
    const wasNotCompleted = !set.completed
    const warm = isWarmup(set)

    // 1) Yerel kayda yaz; sunucuya arka planda gider
    const id = saveSet(activeBlockData, set, workoutName)
    const markDone = (blocks: ActiveExercise[]) =>
      blocks.map((e, bi) => {
        if (bi !== activeBlock) return e
        const sets = e.sets.map((s, i) =>
          i === activeSetIdx ? { ...s, id, completed: true } : s
        )
        return {
          ...e,
          sets:
            e.target && wasNotCompleted
              ? carryWeight(sets, activeSetIdx, previousSetsMap[e.exercise.id])
              : sets,
        }
      })
    setExercises(markDone)
    // Isınmadan sonra dinlenme sayacı ve hareket değişimi yok
    const step =
      activeBlockData.target && !warm ? nextStep(markDone(exercises), activeBlock) : null

    // 2) Feedback + rest immediately (don't wait for network)
    if (wasNotCompleted) {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.(20)
      }
      const rest = warm ? false : step ? step.rest : true
      if (rest) {
        const next = markDone(exercises)[step?.block ?? activeBlock]
        const idx = nextSetIdx(next)
        startRest(
          activeBlockData.target?.rest_sec ?? DEFAULT_REST,
          idx >= 0 ? `Sırada ${next.exercise.name}, ${setLabel(next.sets, idx)}` : ''
        )
      } else stopRest()
    }
    setActiveSetOverride(null)

    // 3) Auto-advance to next block if last set
    if (step) {
      setActiveBlock(step.block)
    } else if (wasNotCompleted && !activeBlockData.target) {
      const allDone = isDone(markDone(exercises)[activeBlock])
      if (allDone && activeBlock < exercises.length - 1) {
        setTimeout(() => setActiveBlock(b => b + 1), 100)
      }
    }

  }, [activeBlockData, activeSetIdx, activeBlock, exercises, previousSetsMap, saveSet, workoutName])

  const completedTotal = exercises.reduce(
    (a, e) => a + e.sets.filter(s => s.completed).length,
    0
  )

  /** Hiç set tamamlanmadıysa taslağı ve varsa boş kaydı siler. */
  const discardIfEmpty = () => {
    if (completedTotal > 0) return false
    stopRest()
    closedRef.current = true
    clearSnapshot()
    if (workoutIdRef.current) {
      write({ table: 'workouts', kind: 'delete', id: workoutIdRef.current })
    }
    return true
  }

  const handleClose = () => {
    discardIfEmpty()
    navigate('/', { replace: true })
  }

  const handleFinish = () => {
    const id = workoutIdRef.current
    if (discardIfEmpty() || !id) {
      navigate('/', { replace: true })
      return
    }
    closedRef.current = true
    clearSnapshot()
    stopRest()
    write({
      table: 'workouts',
      kind: 'update',
      id,
      values: { finished_at: new Date().toISOString(), name: workoutName || null },
    })
    // Geri tuşu biten antrenmanın boş ekranına dönmesin
    navigate(`/workout/${id}`, { replace: true })
  }

  // ── Render ────────────────────────────────────────────────────────
  if (!bootstrapped) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-surface-3 border-t-accent-500 animate-spin" />
      </div>
    )
  }

  if (showPicker) {
    return (
      <ExercisePicker
        onSelect={handleSelectExercise}
        onClose={() => {
          setShowPicker(false)
          setReplaceIdx(null)
        }}
        excludeWorkoutId={workoutId}
      />
    )
  }

  const elapsedMin = Math.floor(elapsed / 60)
  const block = activeBlockData
  const everythingDone = exercises.length > 0 && exercises.every(isDone)
  const partner = block?.target?.superset_with_next
    ? exercises[activeBlock + 1]
    : exercises[activeBlock - 1]?.target?.superset_with_next
      ? exercises[activeBlock - 1]
      : undefined

  const go = (i: number) => {
    setActiveBlock(i)
    setActiveSetOverride(null)
    setShowOutline(false)
  }
  const openPicker = () => {
    setShowOutline(false)
    setShowPicker(true)
  }
  const finishButton = (
    <LongPressButton variant="success" size="xl" onComplete={handleFinish} >
      <Check size={18} strokeWidth={2.5} />
      Bitirmek için basılı tut
    </LongPressButton>
  )

  return (
    <div className="flex flex-col min-h-dvh bg-bg lg:max-w-xl lg:mx-auto">
      {/* Başlık */}
      <header className="sticky top-0 z-[8] px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] bg-bg">
        <div className="flex items-center gap-2">
          <button
            onClick={handleClose}
            aria-label="Antrenman ekranını kapat"
            className="w-11 h-11 -ml-2.5 rounded-[13px] text-fg-secondary flex items-center justify-center active:bg-surface-3"
          >
            <X size={22} />
          </button>
          <p className="flex-1 min-w-0 truncate text-[15px] font-semibold">
            {workoutName || 'Antrenman'}
            <span className="ml-2 font-normal text-fg-tertiary tnum">{elapsedMin} dk</span>
          </p>
          {exercises.length > 0 && (
            <button
              onClick={() => setShowOutline(true)}
              aria-label="Tüm hareketleri göster"
              className="h-11 px-3.5 rounded-[13px] bg-surface-2 shadow-[inset_0_0_0_0.5px_var(--color-border)] inline-flex items-center gap-2 text-[14px] font-semibold tnum active:bg-surface-3"
            >
              <ListChecks size={17} /> {activeBlock + 1}/{exercises.length}
            </button>
          )}
        </div>
        {exercises.length > 0 && (
          <div aria-hidden className="mt-2 flex gap-1">
            {exercises.map((b, i) => {
              const total = b.sets.filter(s => !isWarmup(s)).length
              return (
                <span key={b.exercise_order} className="flex-1 h-1 rounded-full bg-surface-3 overflow-hidden">
                  <span
                    className={`block h-full rounded-full transition-[width] duration-300 ${i === activeBlock ? 'bg-accent-300' : 'bg-accent-500'}`}
                    style={{ width: `${total ? (doneCount(b) / total) * 100 : 0}%` }}
                  />
                </span>
              )
            })}
          </div>
        )}
        {waiting > 0 && !online && (
          <p className="mt-2 flex items-center gap-1.5 text-amber-400 text-[13px]">
            <CloudOff size={13} />
            Çevrimdışı. Setlerin telefonda kayıtlı, bağlantı gelince gönderilecek
          </p>
        )}
      </header>

      {!block ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-5 px-6 text-center">
          <p className="text-[17px] font-semibold">Hangi hareketle başlıyorsun?</p>
          <Button size="lg" onClick={openPicker}>
            <Plus size={18} strokeWidth={2.5} /> Hareket ekle
          </Button>
        </div>
      ) : (
        <>
          <main className="flex-1 pt-1 pb-4">
            <ExerciseFocus
              block={block}
              index={activeBlock}
              total={exercises.length}
              partner={partner?.exercise.name}
              previous={previousSetsMap[block.exercise.id]}
              activeIdx={activeSetIdx}
              onSelect={idx => handleSetClick(activeBlock, idx)}
              onMove={d => go(activeBlock + d)}
              onAddSet={() => handleAddSet(activeBlock)}
              onAddWarmup={
                doneCount(block) === 0 ? () => handleAddSet(activeBlock, 'warmup') : undefined
              }
              onReplace={
                block.target && !block.sets.some(s => s.completed)
                  ? () => {
                      setReplaceIdx(activeBlock)
                      setShowPicker(true)
                    }
                  : undefined
              }
            />
          </main>

          <div className="sticky bottom-0 z-10 bg-bg border-t border-border px-4 pt-3 flex flex-col gap-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
            {restRemain !== null && (
              <RestBar
                remain={restRemain}
                onSkip={stopRest}
                onEnableAlerts={canAskAlerts ? enableRestAlerts : undefined}
              />
            )}
            {activeSetIdx >= 0 ? (
              <EntryPad
                block={block}
                setIdx={activeSetIdx}
                picked={activeSetOverride !== null}
                onUpdate={updateActiveSet}
                onComplete={completeActiveSet}
                onDelete={() => handleDeleteSet(activeBlock, activeSetIdx)}
                onCancel={() => setActiveSetOverride(null)}
              />
            ) : everythingDone && hasPlan ? (
              <>
                <p className="pb-1 text-center text-[16px] font-semibold">Tüm setler tamam 💪</p>
                {finishButton}
              </>
            ) : hasPlan ? (
              <PrimaryButton onClick={() => go(nextStep(exercises, activeBlock).block)}>
                Sıradaki harekete geç
              </PrimaryButton>
            ) : (
              <>
                <PrimaryButton onClick={() => handleAddSet(activeBlock)}>
                  <Plus size={19} strokeWidth={2.6} /> Bir set daha
                </PrimaryButton>
                <Button size="lg" full variant="secondary" onClick={openPicker}>
                  Başka harekete geç
                </Button>
                {finishButton}
              </>
            )}
          </div>
        </>
      )}

      {showOutline && (
        <Sheet title="Tüm hareketler" onClose={() => setShowOutline(false)}>
          <WorkoutOutline blocks={exercises} current={activeBlock} onSelect={go} />
          <button
            onClick={openPicker}
            className="-mt-2 h-11 inline-flex items-center justify-center gap-1.5 rounded-[13px] text-[15px] font-semibold text-accent-300 active:bg-surface-3"
          >
            <Plus size={17} strokeWidth={2.5} /> Hareket ekle
          </button>
          {finishButton}
          <label className="flex flex-col gap-1.5 text-[13px] text-fg-tertiary">
            Antrenman adı
            <input
              value={workoutName}
              onChange={e => setWorkoutName(e.target.value)}
              placeholder="Antrenman"
              className="h-12 px-4 rounded-[14px] bg-surface-3 text-fg font-medium outline-none focus:shadow-[inset_0_0_0_1px_var(--color-accent-500)]"
            />
          </label>
        </Sheet>
      )}
    </div>
  )
}
