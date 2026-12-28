/**
 * Dinlenme bitiş sesi. "ambient" oturumu, çalan müziği durdurmadan üstüne
 * karışır (iPhone sessizdeyken duyulmaz).
 */
let ctx: AudioContext | null = null
let stale = false

/** Ses izni dokunuşla açılır; sayaç başlarken ve ekrana dokununca çağrılır. */
export function primeChime() {
  try {
    if (!ctx || stale || ctx.state === 'closed') {
      ctx?.close().catch(() => {})
      const session = (navigator as { audioSession?: { type: string } }).audioSession
      if (session) {
        // iOS arka plandan dönünce oturumu etkin sanıp sessiz kalabiliyor;
        // türü değiştirip geri almak yeniden kurdurur
        session.type = 'auto'
        session.type = 'ambient'
      }
      ctx = new AudioContext()
      stale = false
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
  } catch {
    ctx = null // ses yoksa sayaç yine çalışır
  }
}

/** Arka plana geçince ses bağlantısı bayatlar. */
export const expireChime = () => {
  stale = true
}

export const chimeReady = () => !stale && ctx?.state === 'running'

export function closeChime() {
  ctx?.close().catch(() => {})
  ctx = null
}

export async function playChime() {
  primeChime()
  const c = ctx
  if (!c) return
  if (c.state !== 'running') {
    await Promise.race([c.resume().catch(() => {}), new Promise(r => setTimeout(r, 500))])
    if ((c.state as string) !== 'running') return
  }
  // İki kısa, yükselen nota
  ;[880, 1318.5].forEach((freq, i) => {
    const at = c.currentTime + 0.02 + i * 0.18
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.type = 'triangle'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.7, at + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55)
    osc.connect(gain).connect(c.destination)
    osc.start(at)
    osc.stop(at + 0.6)
  })
}
