'use client'

import { useEffect } from 'react'

/** Servis çalışanını kurar; açılışta ve uygulamaya dönünce yeni sürüme baktırır. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return
    let checked = 0
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < 10 * 60_000) return
      checked = Date.now()
      navigator.serviceWorker.controller?.postMessage('check')
    }
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(check)
      .catch(() => {})
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  return null
}
