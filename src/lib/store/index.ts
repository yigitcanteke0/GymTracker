'use client'

import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Exercise, MuscleGroup, Program, Workout } from '@/types'
import type { SetRow } from '@/lib/training'
import { createClient } from '@/lib/supabase/client'
import { tx } from './idb'

/**
 * Yerel-öncelikli veri katmanı.
 *
 * Ekranlar yalnızca bu bellekteki veriyi okur, ağ beklemez. Her değişiklik önce
 * buraya ve telefondaki sıraya yazılır, sonra sırayla sunucuya gönderilir.
 * Açılışta ve uygulamaya dönünce sunucudaki son hal arka planda alınır.
 */

export interface Data {
  userId: string
  email: string
  meta: Record<string, unknown>
  workouts: Workout[]
  sets: SetRow[]
  exercises: Exercise[]
  muscleGroups: MuscleGroup[]
  programs: Program[]
}

type Table = 'workouts' | 'workout_sets' | 'exercises' | 'programs' | 'profile'

export interface Change {
  table: Table
  kind: 'insert' | 'update' | 'delete'
  id: string
  values?: object
}

interface Op extends Change {
  key: string
  /** Sıradayken birleştirildikçe artar; gönderim sürerken değişen kayıt silinmez. */
  rev: number
  userId: string
}

export interface State {
  /** boot: yerel kayıt okunuyor, out: oturum yok, in: oturum var */
  status: 'boot' | 'out' | 'in'
  data: Data | null
  queue: Op[]
  /** Oturum düşmüş ama yerel veri duruyor. */
  needsLogin: boolean
  /** Hiç veri yokken ilk indirme başarısız oldu. */
  loadFailed: boolean
  /** Sunucunun kalıcı olarak reddettiği değişiklik oldu. */
  rejected: boolean
}

const BOOT: State = {
  status: 'boot',
  data: null,
  queue: [],
  needsLogin: false,
  loadFailed: false,
  rejected: false,
}

let state = BOOT
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach(l => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const getState = () => state
export function useStore(): State {
  return useSyncExternalStore(subscribe, getState, () => BOOT)
}
/** Yalnızca veri yüklendikten sonra çizilen ekranlarda kullanılır. */
export function useData(): Data {
  const { data } = useStore()
  if (!data) throw new Error('Veri yüklenmeden ekran çizildi')
  return data
}

// ── Değişiklikleri uygulama ─────────────────────────────────────────

const LISTS = {
  workouts: 'workouts',
  workout_sets: 'sets',
  exercises: 'exercises',
  programs: 'programs',
} as const

const sameSlot = (a: SetRow, b: SetRow) =>
  a.workout_id === b.workout_id &&
  a.exercise_order === b.exercise_order &&
  a.set_number === b.set_number

export function applyChange(data: Data, c: Change): Data {
  if (c.table === 'profile') return { ...data, meta: { ...data.meta, ...c.values } }
  const key = LISTS[c.table]
  const list = data[key] as { id: string }[]
  if (c.kind === 'update') {
    return { ...data, [key]: list.map(r => (r.id === c.id ? { ...r, ...c.values } : r)) }
  }
  let rest = list.filter(r => r.id !== c.id)
  if (c.kind === 'insert') {
    const row = { ...c.values, id: c.id }
    if (c.table === 'workout_sets') {
      rest = rest.filter(r => !sameSlot(r as SetRow, row as SetRow))
    }
    return { ...data, [key]: [...rest, row] }
  }
  const next = { ...data, [key]: rest }
  if (c.table === 'workouts') next.sets = data.sets.filter(s => s.workout_id !== c.id)
  return next
}

let writeSeq = 0
let counter = 0

/** Değişiklikleri anında uygular ve gönderim sırasına ekler. */
export function write(...changes: Change[]) {
  if (!state.data || changes.length === 0) return
  let data = state.data
  const queue = [...state.queue]
  const touched = new Map<string, Op>()
  for (const c of changes) {
    data = applyChange(data, c)
    const last = queue[queue.length - 1]
    if (
      c.kind === 'update' &&
      last &&
      last.kind !== 'delete' &&
      last.table === c.table &&
      last.id === c.id &&
      last.userId === data.userId
    ) {
      const merged = { ...last, rev: last.rev + 1, values: { ...last.values, ...c.values } }
      queue[queue.length - 1] = merged
      touched.set(merged.key, merged)
    } else {
      const key = `${Date.now()}-${String(counter++).padStart(6, '0')}-${crypto.randomUUID().slice(0, 8)}`
      const op: Op = { ...c, key, rev: 0, userId: data.userId }
      queue.push(op)
      touched.set(key, op)
    }
  }
  writeSeq++
  set({ data, queue })
  tx('readwrite', (kv, q) => {
    touched.forEach(op => q.put(op))
    kv.put(data, 'data')
  }).then(announce)
  scheduleFlush(350)
}

// ── Gönderim ────────────────────────────────────────────────────────

const online = () => navigator.onLine !== false
let supabase: ReturnType<typeof createClient>
let flushTimer: ReturnType<typeof setTimeout> | undefined
let backoff = 2000
let flushing: Promise<void> | null = null

function scheduleFlush(ms: number) {
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, ms)
}

/** Aynı anda tek sekme gönderir. */
export function flush(): Promise<void> {
  clearTimeout(flushTimer)
  return (flushing ??= (
    navigator.locks ? navigator.locks.request('gymtracker-flush', run) : run()
  )
    .catch(() => retryLater())
    .finally(() => {
      flushing = null
    }) as Promise<void>)
}

function retryLater() {
  scheduleFlush(backoff)
  backoff = Math.min(backoff * 2, 60_000)
}

async function run() {
  if (!state.queue.length || !online()) return
  const { data } = await supabase.auth.getSession()
  const userId = data.session?.user.id
  if (!userId) return retryLater()
  let rejected = false
  for (;;) {
    const op = state.queue.find(o => o.userId === userId)
    if (!op) break
    const result = await send(op)
    if (result === 'retry') {
      retryLater()
      break
    }
    backoff = 2000
    if (result === 'reject') rejected = true
    await settle(op, result === 'reject')
  }
  if (rejected) {
    set({ rejected: true })
    lastRefresh = 0
    setTimeout(refresh)
  }
}

async function send(op: Op): Promise<'ok' | 'retry' | 'reject'> {
  if (op.table === 'profile') {
    const { error } = await supabase.auth.updateUser({ data: op.values })
    if (!error) return 'ok'
    return error.status && error.status >= 400 && error.status < 500 && ![401, 403, 429].includes(error.status)
      ? 'reject'
      : 'retry'
  }
  const table = supabase.from(op.table)
  const { error, status } =
    op.kind === 'delete'
      ? await table.delete().eq('id', op.id)
      : op.kind === 'update'
        ? await table.update(op.values ?? {}).eq('id', op.id)
        : // Yanıtı kaybolan ekleme tekrar gönderilebilir; ikinci kayıt oluşmaz
          await table.upsert(
            { ...op.values, id: op.id },
            {
              onConflict:
                op.table === 'workout_sets' ? 'workout_id,exercise_order,set_number' : 'id',
            }
          )
  if (!error) return 'ok'
  // Oturum, hız sınırı, sunucu ve ağ hataları geçicidir. Kodu olmayan yanıt
  // veritabanından değil, aradaki bir ağdan (ör. otel/salon wifi'ı) gelmiştir.
  const permanent =
    !!error.code && status >= 400 && status < 500 && ![401, 408, 429].includes(status)
  if (permanent) console.error('Sunucu değişikliği reddetti', op, error)
  return permanent ? 'reject' : 'retry'
}

/** Gönderilen işlemi sıradan çıkarır; bu sırada değiştiyse yeni hali yine gönderilir. */
async function settle(op: Op, rejected: boolean) {
  writeSeq++
  set({ queue: state.queue.filter(o => o.key !== op.key || (!rejected && o.rev !== op.rev)) })
  await tx('readwrite', (kv, q) => {
    const req = q.get(op.key)
    req.onsuccess = () => {
      if (rejected || req.result?.rev === op.rev) q.delete(op.key)
    }
    // Reddedilen değişiklik kaybolmasın, sonradan incelenebilsin
    if (rejected) kv.put(op, `rejected-${op.key}`)
  })
  announce()
}

// ── Sunucudan tazeleme ──────────────────────────────────────────────

const PAGE = 1000 // PostgREST'in tek istekteki satır sınırı

async function all<T>(table: string, columns = '*'): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order('id')
      .range(from, from + PAGE - 1)
    // Hatalı yanıt boş veri sanılıp yerel kaydın üstüne yazılmasın
    if (error) throw error
    out.push(...(data as T[]))
    if (data.length < PAGE) return out
  }
}

let refreshing: Promise<void> | null = null
let lastRefresh = 0

export function refresh(): Promise<void> {
  return (refreshing ??= doRefresh()
    .catch(() => {
      if (!state.data) set({ loadFailed: true })
    })
    .finally(() => {
      refreshing = null
    }))
}

/** Az önce tazelendiyse tekrar sormaz. */
const refreshIfOld = () => {
  if (Date.now() - lastRefresh > 20_000) refresh()
  else flush()
}

async function doRefresh() {
  if (!online() && state.data) return
  if (state.loadFailed) set({ loadFailed: false })
  for (let attempt = 0; attempt < 3; attempt++) {
    await flush()
    const before = await supabase.auth.getSession()
    const userId = before.data.session?.user.id
    if (!userId) {
      if (!state.data) set({ loadFailed: true })
      return
    }
    const seq = writeSeq
    const [auth, workouts, sets, exercises, muscleGroups, programs] = await Promise.all([
      supabase.auth.getUser(),
      all<Workout>('workouts'),
      all<SetRow>(
        'workout_sets',
        'id, workout_id, exercise_id, exercise_order, set_number, weight_kg, weight_unit, reps, rir, set_type, completed_at'
      ),
      all<Exercise>('exercises'),
      all<MuscleGroup>('muscle_groups'),
      all<Program>('programs'),
    ])
    if (auth.error || auth.data.user.id !== userId) throw auth.error ?? new Error('Oturum değişti')
    // Bu sırada değişiklik yapıldıysa gelen kopya eskidir
    if (seq !== writeSeq) continue
    const fresh: Data = {
      userId,
      email: auth.data.user.email ?? '',
      meta: auth.data.user.user_metadata ?? {},
      workouts,
      sets: sets.map(s => ({ ...s, weight_kg: Number(s.weight_kg) })),
      exercises,
      muscleGroups,
      programs,
    }
    const data = state.queue.filter(o => o.userId === userId).reduce(applyChange, fresh)
    lastRefresh = Date.now()
    set({ status: 'in', data, loadFailed: false, needsLogin: false })
    await tx('readwrite', kv => void kv.put(data, 'data'))
    announce()
    closeForgotten(data)
    return
  }
}

export const ACTIVE_WORKOUT_MAX_MS = 2 * 60 * 60 * 1000

/** Açık unutulan antrenmanları kapatır; yalnızca taze veriyle karar verilir. */
function closeForgotten(data: Data) {
  if (location.pathname === '/workout/active') return
  const used = new Set(data.sets.map(s => s.workout_id))
  write(
    ...data.workouts.flatMap((w): Change[] => {
      const start = new Date(w.started_at).getTime()
      if (w.finished_at || Date.now() - start < ACTIVE_WORKOUT_MAX_MS) return []
      return used.has(w.id)
        ? [
            {
              table: 'workouts',
              kind: 'update',
              id: w.id,
              values: { finished_at: new Date(start + ACTIVE_WORKOUT_MAX_MS).toISOString() },
            },
          ]
        : [{ table: 'workouts', kind: 'delete', id: w.id }]
    })
  )
}

// ── Sekmeler arası ──────────────────────────────────────────────────

let channel: BroadcastChannel | null = null
const announce = () => channel?.postMessage(0)

async function readLocal() {
  const [data, queue] = await Promise.all([
    tx<Data>('readonly', kv => kv.get('data')),
    tx<Op[]>('readonly', (_, q) => q.getAll()),
  ])
  return { data: data ?? null, queue: queue ?? [] }
}

async function adoptOtherTab() {
  for (;;) {
    const seq = writeSeq
    const local = await readLocal()
    if (seq !== writeSeq) continue
    writeSeq++
    if (local.data) set({ ...local, status: 'in' })
    else if (state.data) set({ data: null, queue: [], status: 'out' })
    return
  }
}

// ── Oturum ──────────────────────────────────────────────────────────

/**
 * Safari, sayfanın yazdığı çerezleri 7 günde siler; sunucu aynı çerezleri
 * uzun ömürlü olarak geri yazar. Jeton yenilenmek üzereyken yapılmaz.
 */
let keeping: Promise<unknown> = Promise.resolve()
function keepCookies(session: Session) {
  if ((session.expires_at ?? 0) * 1000 - Date.now() < 5 * 60_000) return
  keeping = fetch('/auth/keep', { method: 'POST' }).catch(() => {})
}

const hasAuthCookie = () => /(^|; )sb-[^=]*-auth-token/.test(document.cookie)
let leaving = false

function onAuth(event: string, session: Session | null) {
  if (session) {
    keepCookies(session)
    const known = state.data?.userId === session.user.id
    set({
      status: 'in',
      needsLogin: false,
      data: known ? state.data : null,
    })
    if (event === 'TOKEN_REFRESHED') return
    if (known) refreshIfOld()
    else refresh()
    return
  }
  if (leaving) return
  if (!state.data) set({ status: 'out' })
  // Çevrimdışıyken jeton yenilenemezse de oturum boş gelir; çerez duruyorsa sorun yok
  else if (event === 'SIGNED_OUT' || !hasAuthCookie()) set({ needsLogin: true })
}

let booted = false
export async function boot() {
  if (booted) return
  booted = true
  supabase = createClient()
  const local = await readLocal()
  if (local.data) set({ ...local, status: 'in' })
  else set({ queue: local.queue })

  // Geri çağrının içinden auth isteği kilitlenmeye yol açar, dışına al
  supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => onAuth(event, session))
  })
  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel('gymtracker')
    channel.onmessage = () => adoptOtherTab()
  }
  window.addEventListener('online', () => {
    backoff = 2000
    refresh()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshIfOld()
    else flush()
  })
  navigator.storage?.persist?.().catch(() => {})
}

/** Hata mesajı döner; başarılıysa null. Gönderilmemiş kayıt varken çıkmaz. */
export async function logout(): Promise<string | null> {
  if (!online()) return 'Çıkış yapmak için internet bağlantısı gerekiyor.'
  await flush()
  if (state.queue.length > 0)
    return 'Henüz gönderilmemiş kayıtların var. Gönderilince tekrar dene.'
  await keeping // geç gelen yanıt silinen çerezleri geri getirmesin
  leaving = true
  const { error } = await supabase.auth.signOut()
  leaving = false
  if (error) return 'Çıkış yapılamadı. Bağlantını kontrol edip tekrar dene.'
  await tx('readwrite', (kv, q) => {
    kv.clear()
    q.clear()
  })
  writeSeq++
  lastRefresh = 0
  set({ ...BOOT, status: 'out' })
  announce()
  return null
}

export const dismissRejected = () => set({ rejected: false })

/** En az `seconds` daha geçerli oturum anahtarı; alınamazsa null. */
export async function accessToken(seconds: number): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  let session = data.session
  if (session && (session.expires_at ?? 0) - Date.now() / 1000 < seconds) {
    session = (await supabase.auth.refreshSession()).data.session
  }
  return session?.access_token ?? null
}

/** Bu cihaz için bekleyen dinlenme bildirimini iptal eder. */
export async function disarmRestAlert(deviceId: string) {
  await supabase.from('rest_alerts').update({ token: null }).eq('device_id', deviceId)
}
