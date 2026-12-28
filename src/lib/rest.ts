'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { chimeReady, closeChime, expireChime, playChime, primeChime } from './chime'
import { armPush, clearRestNotification, disarmPush } from './rest-push'

/**
 * Dinlenme sayacı. Kalan süre değil bitiş anı saklanır; ekran kapansa ya da
 * uygulama silinip açılsa da doğru yerden devam eder. Uygulama öndeyken bitişi
 * kendi sesi, değilken bildirim haber verir.
 */
interface Rest {
  endsAt: number
  /** Bildirimde gösterilecek sıradaki set. */
  text: string
}

const KEY = 'gymtracker.rest'
/** Bitişe bu kadar kala uygulama öndeyse bildirim iptal edilir. */
const HANDOVER_MS = 5000

let rest: Rest | null = null
let armed = false
let handover: ReturnType<typeof setTimeout> | undefined
let finish: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

const visible = () => document.visibilityState === 'visible'

function set(next: Rest | null) {
  rest = next
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // depolama kapalıysa sayaç bellekte sürer
  }
  listeners.forEach(l => l())
}

function arm() {
  if (!rest) return
  const mine = rest
  armed = true
  armPush(
    mine.endsAt,
    mine.text,
    () => rest === mine,
    () => {
      if (rest === mine) armed = false
    }
  )
}

function disarm() {
  if (armed) disarmPush()
  armed = false
}

function schedule() {
  clearTimeout(handover)
  clearTimeout(finish)
  if (!rest) return
  const left = rest.endsAt - Date.now()
  handover = setTimeout(() => {
    // Ses hazır değilse (uygulama yeni açıldı, ekrana dokunulmadı) bildirim kalsın
    if (visible() && chimeReady()) disarm()
  }, Math.max(0, left - HANDOVER_MS))
  finish = setTimeout(end, Math.max(0, left))
}

function end() {
  if (!rest) return
  const late = Date.now() - rest.endsAt
  // Arka planda uyuyan sayaç geç uyanır; o durumda bildirim zaten haber vermiştir
  if (visible() && late < 1500) playChime()
  armed = false
  set(null)
  setTimeout(() => rest || closeChime(), 2500)
}

export function startRest(seconds: number, text: string) {
  primeChime()
  clearRestNotification()
  set({ endsAt: Date.now() + seconds * 1000, text })
  arm()
  schedule()
}

export function stopRest() {
  if (!rest) return
  clearTimeout(handover)
  clearTimeout(finish)
  set(null)
  disarm()
  closeChime()
}

/** Bildirim izni yeni verildiyse süren sayacı da kapsasın. */
export async function enableRestAlerts() {
  const permission = await Notification.requestPermission()
  if (permission === 'granted') arm()
  listeners.forEach(l => l())
}

let started = false
function start() {
  if (started) return
  started = true
  try {
    const saved: Rest | null = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (saved && saved.endsAt > Date.now()) {
      set(saved)
      arm()
    } else set(null)
  } catch {
    set(null)
  }
  schedule()
  clearRestNotification()

  document.addEventListener('visibilitychange', () => {
    if (!visible()) {
      expireChime()
      if (rest && !armed) arm()
      return
    }
    clearRestNotification()
    if (!rest) return closeChime()
    schedule() // uykuda kayan zamanlayıcıları düzelt
    setTimeout(() => rest && visible() && primeChime(), 1000)
  })
  window.addEventListener('online', () => rest && !armed && arm())
  document.addEventListener('pointerdown', () => rest && primeChime(), { passive: true })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Sayacı ayakta tutar; uygulamanın kökünde bir kez çağrılır. */
export function useRestKeeper() {
  useEffect(start, [])
}

/** Kalan saniye; sayaç yoksa null. */
export function useRestRemain(): number | null {
  const current = useSyncExternalStore(
    subscribe,
    () => rest,
    () => null
  )
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!current) return
    const tick = () => setNow(Date.now())
    const first = setTimeout(tick)
    const id = setInterval(tick, 250)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [current])
  if (!current) return null
  return Math.max(0, Math.ceil((current.endsAt - now) / 1000))
}

/** Bildirim izni henüz sorulmadıysa doğru. */
export function useCanAskAlerts(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => 'Notification' in window && 'PushManager' in window && Notification.permission === 'default',
    () => false
  )
}
