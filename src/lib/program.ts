import type {
  ActiveExercise,
  ActiveSet,
  Exercise,
  ProgramDay,
  ProgramExercise,
  ProgramTarget,
} from '@/types'
import type { PreviousSet } from '@/lib/last-performance'

/** Yalnızca yapıştırılan metindeki gün başlıklarını tanımak için. */
const WEEKDAYS = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
]

export const DEFAULT_REST = 120

export const newId = () => crypto.randomUUID()

// ── Etiketler ───────────────────────────────────────────────────────
export function formatReps(t: ProgramTarget): string {
  return t.reps_min === t.reps_max ? `${t.reps_max}` : `${t.reps_min}-${t.reps_max}`
}

export function formatRir(t: Pick<ProgramTarget, 'rir_min' | 'rir_max'>): string {
  const { rir_min: lo, rir_max: hi } = t
  if (lo === null || hi === null) return ''
  if (hi === 0) return 'Failure'
  if (lo === 0) return `RIR ${hi}-Failure`
  return lo === hi ? `RIR ${hi}` : `RIR ${lo}-${hi}`
}

/** "2×5-6 · RIR 1" */
export function formatTarget(t: ProgramTarget): string {
  return [`${t.sets}×${formatReps(t)}`, formatRir(t)].filter(Boolean).join(' · ')
}

// ── Döngü ──────────────────────────────────────────────────────
/** İstanbul saatine göre haftanın günü (0 = Pazartesi). Sunucu UTC çalışır. */
export function istanbulWeekday(d = new Date()): number {
  const s = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Istanbul',
    weekday: 'short',
  }).format(d)
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(s)
}

/** Bu haftanın pazartesi 00:00'ı (İstanbul, UTC+3) — ms epoch. */
export function istanbulWeekStart(now = Date.now()): number {
  const offset = 3 * 3600_000
  const day = 86400_000
  const localMidnight = Math.floor((now + offset) / day) * day
  return localMidnight - istanbulWeekday(new Date(now)) * day - offset
}

/**
 * Program takvime değil sıraya bağlıdır: sıradaki gün, son yapılandan sonra
 * gelen ve bu turda henüz yapılmamış ilk gündür. Ara verilen günler sırayı
 * bozmaz; son güne gelince tur kapanır ve baştan başlanır.
 *
 * @param history Yapılan program günlerinin id'leri, eskiden yeniye.
 */
export function cycleState(
  days: ProgramDay[],
  history: string[]
): { nextId: string | null; doneIds: string[] } {
  const done = new Set<number>()
  let next = 0
  let closed = false
  for (const id of history) {
    const i = days.findIndex(d => d.id === id)
    if (i === -1) continue // silinmiş gün
    if (closed || done.has(i)) done.clear()
    done.add(i)
    const after = days.findIndex((_, k) => k > i && !done.has(k))
    closed = after === -1
    next = closed ? 0 : after
  }
  return {
    nextId: days[next]?.id ?? null,
    doneIds: closed ? [] : [...done].map(i => days[i].id),
  }
}

/** Günü bir sıra öne / arkaya alır. */
export function moveDay(days: ProgramDay[], id: string, delta: -1 | 1): ProgramDay[] {
  const i = days.findIndex(d => d.id === id)
  const to = i + delta
  if (i === -1 || to < 0 || to >= days.length) return days
  const out = [...days]
  ;[out[i], out[to]] = [out[to], out[i]]
  return out
}

// ── Antrenmana dönüştürme ───────────────────────────────────────────
function plannedSet(
  t: ProgramTarget,
  order: number,
  setNumber: number,
  exercise: Exercise,
  prev?: PreviousSet[]
): ActiveSet {
  // Geçen sefer daha az set yapıldıysa son setin değerleriyle devam et
  const p = prev?.[setNumber - 1] ?? prev?.[prev.length - 1]
  return {
    exercise_order: order,
    set_number: setNumber,
    weight_kg: p?.weight_kg ?? 0,
    weight_unit: p?.weight_unit ?? exercise.weight_unit ?? 'kg',
    reps: Math.min(t.reps_max, Math.max(t.reps_min, p?.reps ?? t.reps_max)),
    rir: t.rir_max ?? p?.rir ?? 2,
    set_type: 'working',
    completed: false,
  }
}

/** Çalışma ağırlığından önerilen ısınma basamakları (oran, tekrar). */
function warmupScheme(n: number): [number, number][] {
  if (n === 1) return [[0.6, 8]]
  if (n === 2) return [[0.5, 10], [0.7, 6]]
  return Array.from({ length: n }, (_, i) => [
    0.4 + (0.4 * i) / (n - 1),
    Math.round(10 - (5 * i) / (n - 1)),
  ])
}

export const isWarmup = (s: Pick<ActiveSet, 'set_type'>) => s.set_type === 'warmup'

export function planBlock(
  target: ProgramTarget,
  order: number,
  exercise: Exercise,
  prev?: PreviousSet[]
): ActiveExercise {
  const w = target.warmup_sets
  const working = Array.from({ length: target.sets }, (_, i) => ({
    ...plannedSet(target, order, i + 1, exercise, prev),
    set_number: w + i + 1,
  }))
  const base = working[0]
  const round = base?.weight_unit === 'lbs' ? 5 : 2.5
  const warmups = base
    ? warmupScheme(w).slice(0, w).map(([ratio, reps], i) => ({
        ...base,
        set_number: i + 1,
        set_type: 'warmup' as const,
        weight_kg: Math.round((base.weight_kg * ratio) / round) * round,
        reps,
      }))
    : []
  return { exercise, exercise_order: order, target, sets: [...warmups, ...working] }
}

export function toTarget(e: ProgramExercise): ProgramTarget {
  return {
    warmup_sets: e.warmup_sets,
    sets: e.sets,
    reps_min: e.reps_min,
    reps_max: e.reps_max,
    rir_min: e.rir_min,
    rir_max: e.rir_max,
    superset_with_next: e.superset_with_next,
    rest_sec: e.rest_sec,
    note: e.note,
  }
}

export function buildPlan(
  day: ProgramDay,
  exercises: Exercise[],
  prevMap: Record<string, PreviousSet[]>
): ActiveExercise[] {
  const byId = new Map(exercises.map(e => [e.id, e]))
  return day.exercises.flatMap((pe, i) => {
    const ex = byId.get(pe.exercise_id)
    return ex ? [planBlock(toTarget(pe), i + 1, ex, prevMap[ex.id])] : []
  })
}

/**
 * Veritabanından geri yüklenen (yalnızca tamamlanmış setleri içeren) blokları
 * programla birleştirir: hedefleri ekler, kalan setleri ve hareketleri tamamlar.
 */
export function mergePlan(
  done: ActiveExercise[],
  plan: ActiveExercise[],
  prevMap: Record<string, PreviousSet[]>
): ActiveExercise[] {
  const byOrder = new Map(done.map(b => [b.exercise_order, b]))
  for (const p of plan) {
    const d = byOrder.get(p.exercise_order)
    if (!d) {
      byOrder.set(p.exercise_order, p)
      continue
    }
    const target = p.target!
    const have = new Set(d.sets.map(s => s.set_number))
    const working = d.sets.filter(s => !isWarmup(s)).length
    const rest = planBlock(target, p.exercise_order, d.exercise, prevMap[d.exercise.id])
      .sets.filter(s => !have.has(s.set_number))
    const missing = [
      ...(working === 0 ? rest.filter(isWarmup) : []),
      ...rest.filter(s => !isWarmup(s)).slice(0, Math.max(0, target.sets - working)),
    ]
    byOrder.set(p.exercise_order, {
      ...d,
      target,
      sets: [...d.sets, ...missing].sort((a, b) => a.set_number - b.set_number),
    })
  }
  return [...byOrder.values()].sort((a, b) => a.exercise_order - b.exercise_order)
}

// ── Düzenleme ───────────────────────────────────────────────────────
/** Sıradaki hareketi olmayan süper set bağını temizler. */
export function fixSupersets(list: ProgramExercise[]): ProgramExercise[] {
  return list.map((e, i) =>
    i === list.length - 1 && e.superset_with_next ? { ...e, superset_with_next: false } : e
  )
}

/** Hareketi çıkarır; onun kurduğu ya da ona kurulan süper set bağı da kopar. */
function detach(list: ProgramExercise[], idx: number): ProgramExercise[] {
  return list
    .map((e, i) => (i === idx - 1 && e.superset_with_next ? { ...e, superset_with_next: false } : e))
    .filter((_, i) => i !== idx)
}

/** `toIndex`, taşımadan önceki listeye göre "bu sıranın önüne" demektir. */
export function moveItem(
  days: ProgramDay[],
  itemId: string,
  toDayId: string,
  toIndex: number
): ProgramDay[] {
  const from = days.find(d => d.exercises.some(e => e.id === itemId))
  if (!from) return days
  const idx = from.exercises.findIndex(e => e.id === itemId)
  const same = from.id === toDayId
  if (same && (toIndex === idx || toIndex === idx + 1)) return days
  const item = { ...from.exercises[idx], superset_with_next: false }
  const at = same && toIndex > idx ? toIndex - 1 : toIndex
  return days.map(d => {
    let list = d.exercises
    if (d.id === from.id) list = detach(list, idx)
    if (d.id === toDayId) {
      // Bir süper setin arasına bırakıldıysa üsttekiyle bağ kopar
      list = list.map((e, i) => (i === at - 1 ? { ...e, superset_with_next: false } : e))
      list = [...list.slice(0, at), item, ...list.slice(at)]
    }
    return list === d.exercises ? d : { ...d, exercises: fixSupersets(list) }
  })
}

export function cloneDay(d: ProgramDay): ProgramDay {
  return { ...d, id: newId(), exercises: d.exercises.map(e => ({ ...e, id: newId() })) }
}

/** Set başına ~40 sn çalışma + dinlenme, ısınma başına ~60 sn. Yaklaşık dakika. */
export function estimateMinutes(d: ProgramDay): number {
  const sec = d.exercises.reduce((a, e) => {
    const rest = e.superset_with_next ? 0 : e.rest_sec ?? DEFAULT_REST
    return a + e.sets * (40 + rest) + e.warmup_sets * 60
  }, 0)
  return Math.round(sec / 60)
}

/** parseProgramText'in okuyabildiği biçimde metin. */
export function programToText(p: { name: string; days: ProgramDay[] }): string {
  const line = (e: ProgramExercise, name: string) =>
    `${name}: ${e.sets}x${formatReps(e)}` +
    (formatRir(e) ? `, ${formatRir(e)}` : '') +
    (e.warmup_sets ? ` (${e.warmup_sets} ısınma)` : '')
  const blocks = p.days.map((d, n) => {
    const rows: string[] = []
    for (let i = 0; i < d.exercises.length; i++) {
      const e = d.exercises[i]
      const names = [e.name]
      while (
        d.exercises[i].superset_with_next &&
        d.exercises[i + 1] &&
        line(d.exercises[i + 1], '') === line(e, '')
      ) {
        names.push(d.exercises[++i].name)
      }
      const label = names.length > 1 ? `${names.join(' / ')} (Super Set)` : names[0]
      rows.push(`${rows.length + 1}. ${line(e, label)}`)
    }
    return `${n + 1}. Gün: ${d.name}\n${rows.join('\n')}`
  })
  return [p.name, ...blocks].join('\n\n')
}

// ── Akış ────────────────────────────────────────────────────────────
/** Isınmalar atlanabilir; hareketin bitmesi çalışma setlerine bakar. */
export const isDone = (b: ActiveExercise) => b.sets.every(s => s.completed || isWarmup(s))
export const doneCount = (b: ActiveExercise) =>
  b.sets.filter(s => s.completed && !isWarmup(s)).length

/** Sıradaki setin dizini; hareket bittiyse -1. Çalışma setine geçilince kalan ısınma düşer. */
export function nextSetIdx(b: ActiveExercise): number {
  if (isDone(b)) return -1
  if (doneCount(b) === 0) {
    const w = b.sets.findIndex(s => isWarmup(s) && !s.completed)
    if (w !== -1) return w
  }
  return b.sets.findIndex(s => !isWarmup(s) && !s.completed)
}

/**
 * Bir set tamamlandıktan SONRAKİ duruma bakıp sıradaki bloğu ve dinlenme
 * gerekip gerekmediğini söyler. Süper sette hareketler dönüşümlü gider;
 * tur bitene kadar dinlenme yoktur.
 */
export function nextStep(
  blocks: ActiveExercise[],
  current: number
): { block: number; rest: boolean } {
  let start = current
  while (start > 0 && blocks[start - 1].target?.superset_with_next) start--
  let end = current
  while (end < blocks.length - 1 && blocks[end].target?.superset_with_next) end++

  if (end > start) {
    let pick = -1
    for (let i = start; i <= end; i++) {
      if (isDone(blocks[i])) continue
      if (pick === -1 || doneCount(blocks[i]) < doneCount(blocks[pick])) pick = i
    }
    if (pick !== -1) {
      const midRound =
        pick !== current && doneCount(blocks[pick]) < doneCount(blocks[current])
      return { block: pick, rest: !midRound }
    }
  } else if (!isDone(blocks[current])) {
    return { block: current, rest: true }
  }

  const after = blocks.findIndex((b, i) => i > end && !isDone(b))
  if (after !== -1) return { block: after, rest: true }
  const any = blocks.findIndex(b => !isDone(b))
  return any !== -1 ? { block: any, rest: true } : { block: current, rest: false }
}

/** İlk tamamlanmamış blok; yarım kalan varsa öncelikli. */
export function resumeBlock(blocks: ActiveExercise[]): number {
  const half = blocks.findIndex(b => !isDone(b) && b.sets.some(s => s.completed))
  if (half !== -1) return half
  const open = blocks.findIndex(b => !isDone(b))
  return open !== -1 ? open : Math.max(0, blocks.length - 1)
}

/**
 * Tamamlanan setin ağırlığını sonraki boş setlere taşır; geçen sefer setler
 * arasında fark varsa (ör. 40 → 37.5) o farkı korur.
 */
export function carryWeight(
  sets: ActiveSet[],
  idx: number,
  prev?: PreviousSet[]
): ActiveSet[] {
  const from = sets[idx]
  if (isWarmup(from)) return sets
  // prev yalnızca çalışma setlerini içerir
  const nth = (i: number) => sets.slice(0, i).filter(s => !isWarmup(s)).length
  return sets.map((s, j) => {
    if (j <= idx || s.completed || isWarmup(s)) return s
    const a = prev?.[nth(idx)]
    const b = prev?.[nth(j)]
    const diff =
      a && b && a.weight_unit === from.weight_unit && b.weight_unit === from.weight_unit
        ? b.weight_kg - a.weight_kg
        : 0
    return {
      ...s,
      weight_kg: Math.max(0, Math.round((from.weight_kg + diff) * 10) / 10),
      weight_unit: from.weight_unit,
    }
  })
}

// ── Metinden program okuma ──────────────────────────────────────────
export interface ParsedExercise extends ProgramTarget {
  name: string
}
export interface ParsedProgram {
  name: string
  days: { name: string; exercises: ParsedExercise[] }[]
}

const SETS_RE = /(\d+)\s*[x×*]\s*(\d+)(?:\s*[-–—]\s*(\d+))?/i

function parseItem(line: string): ParsedExercise[] | null {
  const text = line.replace(/^\s*(?:\d+\s*[.)]|[-*•])\s*/, '')
  const m = SETS_RE.exec(text)
  if (!m) return null
  const rawName = text.slice(0, m.index).replace(/[\s:,\-–—(]+$/, '').trim()
  if (!rawName) return null
  const rest = text.slice(m.index + m[0].length)

  const a = Number(m[2])
  const b = m[3] ? Number(m[3]) : a
  let rir: [number, number] | null = null
  const r = /rir\s*:?\s*(\d)(?:\s*[-–—]\s*(\d|fail|tüken))?/i.exec(rest)
  if (r) {
    const x = Number(r[1])
    const y = r[2] === undefined ? x : /\d/.test(r[2]) ? Number(r[2]) : 0
    rir = [Math.min(x, y, 5), Math.min(Math.max(x, y), 5)]
  } else if (/fail|tüken/i.test(rest)) {
    rir = [0, 0]
  }
  const w = /(\d+)\s*(?:x\s*)?(?:set\s*)?(?:ısınma|isinma|warm)/i.exec(rest)

  const base = {
    warmup_sets: w ? Math.min(Number(w[1]), 10) : 0,
    sets: Math.min(Math.max(Number(m[1]), 1), 20),
    reps_min: Math.min(a, b),
    reps_max: Math.max(a, b),
    rir_min: rir ? rir[0] : null,
    rir_max: rir ? rir[1] : null,
  }
  const superRe = /\(?\s*s[uü]per\s*-?\s*set\s*\)?/i
  const isSuper = superRe.test(line)
  const names = isSuper
    ? rawName.replace(superRe, '').split(/\s*[/+]\s*/).map(s => s.trim()).filter(Boolean)
    : [rawName]
  return names.map((name, i) => ({
    ...base,
    name,
    superset_with_next: i < names.length - 1,
  }))
}

export function parseProgramText(text: string): ParsedProgram {
  let title = ''
  const days: ParsedProgram['days'] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const items = parseItem(line)
    if (items) {
      if (days.length === 0) days.push({ name: 'Gün 1', exercises: [] })
      days[days.length - 1].exercises.push(...items)
      continue
    }
    const [head] = line.split(/\s*[:–—]\s*|\s+-\s+/)
    const weekday = WEEKDAYS.findIndex(
      w => w.toLocaleLowerCase('tr') === head.trim().toLocaleLowerCase('tr')
    )
    const isDayHeader = weekday !== -1 || /^(?:gün|gun|day)\s*\d+|^\d+\.?\s*(?:gün|gun|day)/i.test(head)
    if (!isDayHeader && !title && days.length === 0) {
      title = line
      continue
    }
    const label = line.slice(head.length).replace(/^[\s:–—-]+/, '').trim()
    const numbered = /^(?:gün|gun|day)\s*\d+$|^\d+\.?\s*(?:gün|gun|day)$/i.test(head.trim())
    days.push({
      name: (weekday !== -1 || numbered ? label || head.trim() : '') || line.replace(/:$/, ''),
      exercises: [],
    })
  }
  return { name: title || 'Programım', days: days.filter(d => d.exercises.length > 0) }
}

// ── Egzersiz eşleştirme ─────────────────────────────────────────────
const TOKENS: Record<string, string> = {
  triceps: 'tricep',
  tri: 'tricep',
  db: 'dumbbell',
  bb: 'barbell',
  ext: 'extension',
  rdl: 'romanian deadlift',
}
const ALIASES: Record<string, string> = {
  'lateral raise': 'db lateral raise',
  'cable row': 'seated cable row',
  'chest fly machine': 'machine fly',
}
const key = (name: string) =>
  (ALIASES[name.toLowerCase().trim()] ?? name)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(t => TOKENS[t] ?? t)
    .join(' ')
    .split(' ')
    .sort()
    .join(' ')

/** Kelime sırasından bağımsız tam eşleşme ("Shoulder Press Machine" = "Machine Shoulder Press"). */
export function matchExercise(name: string, exercises: Exercise[]): Exercise | null {
  const exact = exercises.find(e => e.name.toLowerCase() === name.toLowerCase())
  return exact ?? exercises.find(e => key(e.name) === key(name)) ?? null
}

export function guessEquipment(name: string): Exercise['equipment'] {
  const n = name.toLowerCase()
  if (/smith|machine|plate|leg (press|curl|ext)|calf|pec/.test(n)) return 'machine'
  if (/cable|rope|pushdown|pulldown/.test(n)) return 'cable'
  if (/dumbbell|\bdb\b|hammer/.test(n)) return 'dumbbell'
  if (/barbell|deadlift|squat|bench/.test(n)) return 'barbell'
  if (/pull-?up|\bchin|dip|plank|push-?up/.test(n)) return 'bodyweight'
  return 'other'
}

export function guessMuscleGroup(name: string): string {
  const n = name.toLowerCase()
  if (/crunch|\babs?\b|plank|sit-?up|leg raise/.test(n)) return 'Karın'
  if (/hip thrust|glute/.test(n)) return 'Kalça'
  if (/\bleg\b|squat|calf|deadlift|lunge/.test(n)) return 'Bacak'
  if (/tricep|pushdown|skull|kickback|rope ext|overhead.*ext/.test(n)) return 'Triceps'
  if (/curl/.test(n)) return 'Biceps'
  if (/delt|lateral|shoulder|overhead|ohp|arnold/.test(n)) return 'Omuz'
  if (/\brows?\b|pulldown|pull-?up|\bchin|\blat\b/.test(n)) return 'Sırt'
  return 'Göğüs'
}

export function parsedToDays(
  parsed: ParsedProgram,
  resolve: (name: string) => { id: string; name: string }
): ProgramDay[] {
  return parsed.days.map(d => ({
    id: newId(),
    name: d.name,
    exercises: d.exercises.map(({ name, ...target }) => {
      const ex = resolve(name)
      return { ...target, id: newId(), exercise_id: ex.id, name: ex.name }
    }),
  }))
}

