import { useEffect } from 'react'

/** `on` iken ve uygulama öndeyken ekranın kararmasını engeller. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let asking = false
    let off = false
    const ask = async () => {
      if (off || asking || (lock && !lock.released) || document.visibilityState !== 'visible') return
      asking = true
      try {
        lock = await navigator.wakeLock.request('screen')
        if (off) lock.release()
      } catch {
        // iOS bazen dokunuş ister; sonraki dokunuşta yeniden denenir
      }
      asking = false
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    document.addEventListener('pointerup', ask, { passive: true })
    return () => {
      off = true
      document.removeEventListener('visibilitychange', ask)
      document.removeEventListener('pointerup', ask)
      lock?.release().catch(() => {})
    }
  }, [on])
}
