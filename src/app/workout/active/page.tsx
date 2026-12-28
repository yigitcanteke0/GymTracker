'use client'

import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X, Check, ListChecks, CloudOff } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type {
  ActiveExercise,
  ActiveSet,
  Exercise,
  Program,
  SetType,
  WorkoutSet,
} from '@/types'
import {
  fetchLastPerformanceMap,
  type LastPerformanceMap,
  type PreviousSet,
} from '@/lib/last-performance'
import { getOrAutoCloseActiveWorkout } from '@/lib/active-workout'
import {
  saveSnapshot,
  loadSnapshot,
  clearSnapshot,
} from '@/lib/active-workout-cache'
import { withRetry, unwrap } from '@/lib/retry'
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
import { useOnline } from '@/hooks/use-online'
import { ExercisePicker } from '@/components/workout/exercise-picker'
import {
  EntryPad,
  ExerciseFocus,
  PrimaryButton,
  RestBar,
  WorkoutOutline,
} from '@/components/workout/workout-focus'
import { Sheet } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { LongPressButton } from '@/components/ui/long-press-button'

export default function ActiveWorkoutPage() {
  const router = useRouter()
  const supabase = createClient()
  const online = useOnline()
  const startedAt = useRef(new Date().toISOString())
  const userIdRef = useRef<string | null>(null)
  /** Hangi program gününden başlatıldı (boş antrenmanda null). */
  const programRef = useRef<{ programId: string; dayId: string } | null>(null)
  const workoutIdRef = useRef<string | null>(null)
  const creatingRef = useRef<Promise<string | null> | null>(null)
  const syncingRef = useRef(new Map<string, Promise<{ ok: boolean; id?: string }>>())

  const [bootstrapped, setBootstrapped] = useState(false)
  const [workoutId, setWorkoutId] = useState<string | null>(null)
  const [workoutName, setWorkoutName] = useState('')
  const [exercises, setExercises] = useState<ActiveExercise[]>([])
  const [previousSetsMap, setPreviousSetsMap] = useState<Record<string, PreviousSet[]>>({})
  const [activeBlock, setActiveBlock] = useState(0)
  const [activeSetOverride, setActiveSetOverride] = useState<number | null>(null)
  const [showPicker, setShowPicker] = useState(false)
  /** Seçici, yeni eklemek yerine bu bloktaki hareketi değiştirsin. */
  const [replaceIdx, setReplaceIdx] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)

  const [elapsed, setElapsed] = useState(0)
  const [resting, setResting] = useState(false)
  const [restRemain, setRestRemain] = useState(0)
  const [showOutline, setShowOutline] = useState(false)

  // ── Mount: resume from DB, fall back to snapshot, then flush pending
  useEffect(() => {
    let mounted = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }
      userIdRef.current = user.id

      const active = await getOrAutoCloseActiveWorkout(supabase, user.id)
      if (!mounted) return

      const activeId = active?.id ?? null

      // Prev-performance map (excluding the current workout)
      const perfMap: LastPerformanceMap = await fetchLastPerformanceMap(supabase, {
        excludeWorkoutId: activeId,
      })
      if (!mounted) return
      const prevMap: Record<string, PreviousSet[]> = {}
      for (const eid in perfMap) {
        prevMap[eid] = perfMap[eid].sets
      }
      setPreviousSetsMap(prevMap)

      /** Program gününü hedefleriyle birlikte antrenman bloklarına çevirir. */
      const loadPlan = async (dayId: string) => {
        const { data } = await supabase.from('programs').select('*')
        for (const p of (data ?? []) as Program[]) {
          const day = p.days.find(d => d.id === dayId)
          if (!day) continue
          const { data: exs } = await supabase
            .from('exercises')
            .select('*, muscle_group:muscle_groups(*)')
            .in('id', day.exercises.map(e => e.exercise_id))
          return {
            programId: p.id,
            day,
            blocks: buildPlan(day, (exs ?? []) as Exercise[], prevMap),
          }
        }
        return null
      }

      if (active) {
        workoutIdRef.current = active.id
        setWorkoutId(active.id)
        if (active.program_id && active.program_day_id) {
          programRef.current = {
            programId: active.program_id,
            dayId: active.program_day_id,
          }
        }
        setWorkoutName(active.name ?? '')
        startedAt.current = active.started_at

        const { data: sets } = await supabase
          .from('workout_sets')
          .select('*, exercise:exercises(*, muscle_group:muscle_groups(*))')
          .eq('workout_id', active.id)
          .order('exercise_order')
          .order('set_number')

        if (!mounted) return

        const groupMap = new Map<number, ActiveExercise>()
        for (const s of (sets ?? []) as WorkoutSet[]) {
          let group = groupMap.get(s.exercise_order)
          if (!group) {
            group = {
              exercise: s.exercise as Exercise,
              exercise_order: s.exercise_order,
              sets: [],
            }
            groupMap.set(s.exercise_order, group)
          }
          group.sets.push({
            id: s.id,
            exercise_order: s.exercise_order,
            set_number: s.set_number,
            weight_kg: Number(s.weight_kg),
            weight_unit: s.weight_unit ?? group.exercise.weight_unit ?? 'kg',
            reps: s.reps ?? 0,
            rir: s.rir ?? 2,
            set_type: s.set_type,
            completed: true,
          })
        }

        // Merge with snapshot if same workout (preserves pending edits)
        const snap = loadSnapshot(user.id)
        if (snap && snap.workoutId === active.id) {
          // Add any local-only sets (no DB id, present in snapshot)
          for (const snapEx of snap.exercises) {
            const existing = groupMap.get(snapEx.exercise_order)
            if (!existing) {
              // Snapshot has an exercise we don't have from DB — add it
              groupMap.set(snapEx.exercise_order, snapEx)
            } else {
              existing.target = snapEx.target
              // Add snapshot sets that aren't yet in DB
              for (const ss of snapEx.sets) {
                if (!ss.id && !existing.sets.find(es => es.set_number === ss.set_number)) {
                  existing.sets.push(ss)
                }
              }
              existing.sets.sort((a, b) => a.set_number - b.set_number)
            }
          }
        }

        let restored = Array.from(groupMap.values()).sort(
          (a, b) => a.exercise_order - b.exercise_order
        )
        // Yerel kayıt yoksa (başka cihaz, temizlenmiş depolama) programın
        // kalanını yeniden kur
        if (active.program_day_id && !restored.some(b => b.target)) {
          const plan = await loadPlan(active.program_day_id)
          if (!mounted) return
          if (plan) restored = mergePlan(restored, plan.blocks, prevMap)
        }
        setExercises(restored)
        if (restored.length > 0) {
          setActiveBlock(
            restored.some(b => b.target) ? resumeBlock(restored) : restored.length - 1
          )
        }
      } else {
        // No DB workout — try snapshot recovery
        const dayId = new URLSearchParams(window.location.search).get('day')
        const saved = loadSnapshot(user.id)
        const touched = saved?.exercises.some(e => e.sets.some(s => s.completed))
        // Hiç set yapılmamış bir program taslağı, yalnızca aynı gün yeniden
        // açılıyorsa geri yüklenir; yoksa yeni seçim geçerlidir.
        const snap =
          saved && (touched || (saved.programDayId ?? null) === dayId) ? saved : null
        const plan = !snap && dayId ? await loadPlan(dayId) : null
        if (!mounted) return
        if (plan) {
          programRef.current = { programId: plan.programId, dayId: plan.day.id }
          setWorkoutName(plan.day.name)
          setExercises(plan.blocks)
        } else if (snap) {
          if (snap.programId && snap.programDayId) {
            programRef.current = {
              programId: snap.programId,
              dayId: snap.programDayId,
            }
          }
          setWorkoutName(snap.workoutName)
          startedAt.current = snap.startedAt
          setExercises(snap.exercises)
          // workoutId stays null — will be lazily created on next action / flush
          if (snap.exercises.length > 0) {
            setActiveBlock(
              snap.exercises.some(b => b.target)
                ? resumeBlock(snap.exercises)
                : snap.exercises.length - 1
            )
          }
        }
      }

      setBootstrapped(true)
    })()
    return () => {
      mounted = false
    }
  }, [supabase, router])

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

  useEffect(() => {
    if (!resting) return
    const id = setInterval(() => {
      setRestRemain(r => {
        if (r <= 1) {
          setResting(false)
          return 0
        }
        return r - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [resting])

  // ── Debounced snapshot save ──────────────────────────────────────
  useEffect(() => {
    if (!bootstrapped) return
    const t = setTimeout(() => {
      saveSnapshot({
        workoutId,
        workoutName,
        startedAt: startedAt.current,
        exercises,
        programId: programRef.current?.programId ?? null,
        programDayId: programRef.current?.dayId ?? null,
        savedAt: Date.now(),
        userId: userIdRef.current,
      })
    }, 400)
    return () => clearTimeout(t)
  }, [bootstrapped, workoutId, workoutName, exercises])

  // ── Debounced name persistence (best effort, with retry) ─────────
  useEffect(() => {
    if (!workoutId || !bootstrapped) return
    const t = setTimeout(() => {
      withRetry(
        () =>
          unwrap(
            supabase
              .from('workouts')
              .update({ name: workoutName || null })
              .eq('id', workoutId)
              .select()
              .single()
          ),
        { retries: 3 }
      ).catch(() => {
        /* snapshot has it */
      })
    }, 600)
    return () => clearTimeout(t)
  }, [workoutName, workoutId, bootstrapped, supabase])

  // ── Derived ───────────────────────────────────────────────────────
  const pendingSyncSets = exercises.reduce(
    (a, e) => a + e.sets.filter(s => s.completed && !s.id).length,
    0
  )

  const activeBlockData = exercises[activeBlock]
  const activeSetIdx = useMemo(() => {
    if (!activeBlockData) return -1
    if (activeSetOverride !== null && activeBlockData.sets[activeSetOverride]) {
      return activeSetOverride
    }
    return nextSetIdx(activeBlockData)
  }, [activeBlockData, activeSetOverride])

  // ── Helpers ───────────────────────────────────────────────────────
  const createWorkout = useCallback(async (): Promise<string | null> => {
    const userId =
      userIdRef.current ?? (await supabase.auth.getUser()).data.user?.id ?? null
    if (!userId) return null
    userIdRef.current = userId
    try {
      const row = await withRetry(() =>
        unwrap(
          supabase
            .from('workouts')
            .insert({
              user_id: userId,
              name: workoutName || null,
              started_at: startedAt.current,
              program_id: programRef.current?.programId ?? null,
              program_day_id: programRef.current?.dayId ?? null,
            })
            .select()
            .single()
        )
      )
      if (!row) return null
      const id = (row as { id: string }).id
      workoutIdRef.current = id
      setWorkoutId(id)
      return id
    } catch {
      return null
    }
  }, [workoutName, supabase])

  /** Aynı anda gelen çağrılar tek bir antrenman kaydını paylaşır. */
  const ensureWorkout = useCallback(async (): Promise<string | null> => {
    if (workoutIdRef.current) return workoutIdRef.current
    creatingRef.current ??= createWorkout().finally(() => {
      creatingRef.current = null
    })
    return creatingRef.current
  }, [createWorkout])

  // ── Sync a single set (insert or update) with retry ──────────────
  const writeSet = useCallback(
    async (
      blockIdx: number,
      setIdx: number
    ): Promise<{ ok: boolean; id?: string }> => {
      const ex = exercises[blockIdx]
      const set = ex?.sets[setIdx]
      if (!ex || !set) return { ok: false }

      const woId = await ensureWorkout()
      if (!woId) return { ok: false }

      const payload = {
        workout_id: woId,
        exercise_id: ex.exercise.id,
        exercise_order: ex.exercise_order,
        set_number: set.set_number,
        weight_kg: set.weight_kg,
        weight_unit: set.weight_unit,
        reps: set.reps,
        rir: isWarmup(set) ? null : set.rir,
        set_type: set.set_type,
      }

      try {
        if (set.id) {
          await withRetry(() =>
            unwrap(
              supabase
                .from('workout_sets')
                .update(payload)
                .eq('id', set.id!)
                .select()
                .single()
            )
          )
          return { ok: true, id: set.id }
        } else {
          const inserted = (await withRetry(() =>
            unwrap(
              supabase
                .from('workout_sets')
                .upsert(payload, {
                  onConflict: 'workout_id,exercise_order,set_number',
                })
                .select()
                .single()
            )
          )) as { id: string } | null
          if (!inserted) return { ok: false }
          return { ok: true, id: inserted.id }
        }
      } catch {
        return { ok: false }
      }
    },
    [exercises, ensureWorkout, supabase]
  )

  /** Henüz kaydı olmayan bir set için süren isteği tekrar başlatmaz. */
  const syncSet = useCallback(
    (blockIdx: number, setIdx: number): Promise<{ ok: boolean; id?: string }> => {
      const set = exercises[blockIdx]?.sets[setIdx]
      if (!set || set.id) return writeSet(blockIdx, setIdx)
      const key = `${set.exercise_order}:${set.set_number}`
      const running = syncingRef.current.get(key)
      if (running) return running
      const p = writeSet(blockIdx, setIdx).finally(() => syncingRef.current.delete(key))
      syncingRef.current.set(key, p)
      return p
    },
    [exercises, writeSet]
  )

  const hasPlan = exercises.some(e => e.target)
  // Hareket değişince başlıktan başla
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [activeBlock])

  // ── Reconnect: flush any pending sets ─────────────────────────────
  useEffect(() => {
    if (!online || !bootstrapped) return
    if (pendingSyncSets === 0) return

    let cancelled = false
    ;(async () => {
      // Iterate by indices because state may mutate during loop
      for (let bi = 0; bi < exercises.length; bi++) {
        for (let si = 0; si < exercises[bi].sets.length; si++) {
          const s = exercises[bi].sets[si]
          if (cancelled) return
          if (!s.completed || s.id) continue
          const result = await syncSet(bi, si)
          if (result.ok && result.id) {
            setExercises(prev =>
              prev.map((e, eb) =>
                eb !== bi
                  ? e
                  : {
                      ...e,
                      sets: e.sets.map((ss, sj) =>
                        sj !== si ? ss : { ...ss, id: result.id }
                      ),
                    }
              )
            )
          }
        }
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, bootstrapped, pendingSyncSets])

  // ── Handlers ──────────────────────────────────────────────────────
  const handleSelectExercise = useCallback(
    async (exercise: Exercise, previousSets?: PreviousSet[]) => {
      // Lazy-create the workout row (with retry); if offline, this fails
      // silently and snapshot still preserves user intent. Program
      // antrenmanında kayıt ilk tamamlanan setle oluşur.
      if (!programRef.current) await ensureWorkout()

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
    [exercises.length, ensureWorkout, replaceIdx]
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

      // DB delete only if it was already synced
      if (set.id) {
        withRetry(
          () =>
            unwrap(
              supabase
                .from('workout_sets')
                .delete()
                .eq('id', set.id!)
                .select()
                .maybeSingle()
            ),
          { retries: 3 }
        ).catch(() => {
          /* snapshot will preserve user intent until next online flush */
        })
      }
    },
    [exercises, activeSetOverride, supabase]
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

  const completeActiveSet = useCallback(async () => {
    if (!activeBlockData || activeSetIdx < 0) return

    const set = activeBlockData.sets[activeSetIdx]
    if (!set) return
    const wasNotCompleted = !set.completed
    const warm = isWarmup(set)

    // 1) Optimistic local mark — UI is instant regardless of network
    const markDone = (blocks: ActiveExercise[]) =>
      blocks.map((e, bi) => {
        if (bi !== activeBlock) return e
        const sets = e.sets.map((s, i) =>
          i === activeSetIdx ? { ...s, completed: true } : s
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
      setRestRemain(rest ? activeBlockData.target?.rest_sec ?? DEFAULT_REST : 0)
      setResting(rest)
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

    // 4) Background sync (with retry). Failure → snapshot still has it +
    //    pending-flush will retry on reconnect.
    const result = await syncSet(activeBlock, activeSetIdx)
    if (result.ok && result.id && !set.id) {
      setExercises(prev =>
        prev.map((e, bi) =>
          bi !== activeBlock
            ? e
            : {
                ...e,
                sets: e.sets.map((s, i) =>
                  i === activeSetIdx ? { ...s, id: result.id } : s
                ),
              }
        )
      )
    }
  }, [activeBlockData, activeSetIdx, activeBlock, exercises, previousSetsMap, syncSet])

  /**
   * Close (X). If no completed sets, discard the workout: delete the DB row
   * (if it was lazily created), clear the snapshot, then navigate. Background
   * delete — UI doesn't wait for the network round-trip.
   */
  const handleClose = useCallback(() => {
    const completedTotal = exercises.reduce(
      (a, e) => a + e.sets.filter(s => s.completed).length,
      0
    )
    if (completedTotal === 0) {
      clearSnapshot()
      const id = workoutId
      if (id) {
        // Fire-and-forget — auto-purge in active-workout.ts will catch any miss
        withRetry(
          () =>
            unwrap(
              supabase
                .from('workouts')
                .delete()
                .eq('id', id)
                .select()
                .maybeSingle()
            ),
          { retries: 2 }
        ).catch(() => {})
      }
    }
    router.push('/')
  }, [exercises, workoutId, router, supabase])

  const handleFinish = async () => {
    setSaving(true)
    try {
      const completedTotal = exercises.reduce(
        (a, e) => a + e.sets.filter(s => s.completed).length,
        0
      )

      if (!workoutId || completedTotal === 0) {
        if (workoutId) {
          await withRetry(
            () =>
              unwrap(
                supabase
                  .from('workouts')
                  .delete()
                  .eq('id', workoutId)
                  .select()
                  .maybeSingle()
              ),
            { retries: 3 }
          ).catch(() => {})
        }
        clearSnapshot()
        router.push('/')
        return
      }

      // Wait for any pending sync first (best effort, time-boxed)
      if (pendingSyncSets > 0) {
        const flushDeadline = Date.now() + 3000
        for (let bi = 0; bi < exercises.length && Date.now() < flushDeadline; bi++) {
          for (
            let si = 0;
            si < exercises[bi].sets.length && Date.now() < flushDeadline;
            si++
          ) {
            const s = exercises[bi].sets[si]
            if (s.completed && !s.id) {
              const r = await syncSet(bi, si)
              if (r.ok && r.id) {
                setExercises(prev =>
                  prev.map((e, eb) =>
                    eb !== bi
                      ? e
                      : {
                          ...e,
                          sets: e.sets.map((ss, sj) =>
                            sj !== si ? ss : { ...ss, id: r.id }
                          ),
                        }
                  )
                )
              }
            }
          }
        }
      }

      await withRetry(() =>
        unwrap(
          supabase
            .from('workouts')
            .update({ finished_at: new Date().toISOString() })
            .eq('id', workoutId)
            .select()
            .single()
        )
      )

      clearSnapshot()
      // Geri tuşu biten antrenmanın boş ekranına dönmesin
      router.replace(`/workout/${workoutId}`)
    } catch (err) {
      console.error(err)
      setSaving(false)
    }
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
    <LongPressButton variant="success" size="xl" onComplete={handleFinish} disabled={saving}>
      <Check size={18} strokeWidth={2.5} />
      {saving ? 'Kaydediliyor…' : 'Bitirmek için basılı tut'}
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
        {pendingSyncSets > 0 && !online && (
          <p className="mt-2 flex items-center gap-1.5 text-amber-400 text-[13px]">
            <CloudOff size={13} />
            {pendingSyncSets} set telefonda kayıtlı, bağlantı gelince gönderilecek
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
            {resting && (
              <RestBar
                remain={restRemain}
                onSkip={() => {
                  setResting(false)
                  setRestRemain(0)
                }}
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
