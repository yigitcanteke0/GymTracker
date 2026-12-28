'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { CloudOff, RefreshCcw, TriangleAlert } from 'lucide-react'
import { useOnline } from '@/hooks/use-online'
import { dismissRejected, useStore } from '@/lib/store'

const pill =
  'pointer-events-auto min-h-10 px-4 py-2 rounded-full bg-surface-elevated shadow-[inset_0_0_0_0.5px_var(--color-border-2),0_6px_20px_rgb(0_0_0_/_0.45)] text-[13.5px] font-medium text-fg-secondary flex items-center gap-2 animate-fade-up'

/** Alt menünün üstünde tek satırlık durum: çevrimdışı, oturum, yeni sürüm. */
export function ConnectionIndicator() {
  const online = useOnline()
  const pathname = usePathname()
  const { data, queue, needsLogin, rejected } = useStore()
  const [updated, setUpdated] = useState(false)

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data === 'updated') setUpdated(true)
    }
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [])

  // Canlı giriş ekranı durumu kendi başlığında gösterir, alttaki tuşlar örtülmesin
  if (!data || pathname === '/workout/active') return null

  let body: React.ReactNode = null
  if (rejected) {
    body = (
      <button onClick={dismissRejected} className={pill}>
        <TriangleAlert size={15} className="text-amber-400 shrink-0" />
        Bir değişiklik sunucuya kaydedilemedi. Tamam
      </button>
    )
  } else if (!online) {
    body = (
      <p className={pill}>
        <CloudOff size={15} className="text-amber-400 shrink-0" />
        {queue.length > 0
          ? 'Çevrimdışı. Değişikliklerin telefonda kayıtlı'
          : 'Çevrimdışı. Kullanmaya devam edebilirsin'}
      </p>
    )
  } else if (needsLogin) {
    body = (
      <a href="/login" className={pill}>
        <TriangleAlert size={15} className="text-amber-400 shrink-0" />
        Eşitleme için yeniden giriş yap
      </a>
    )
  } else if (updated) {
    body = (
      <button onClick={() => window.location.reload()} className={pill}>
        <RefreshCcw size={15} className="shrink-0" />
        Yeni sürüm hazır. Yenile
      </button>
    )
  }
  if (!body) return null

  const nav = !pathname.startsWith('/workout')
  return (
    <div
      role="status"
      className={`fixed inset-x-0 z-[45] px-4 flex justify-center pointer-events-none lg:left-[224px] lg:bottom-6 ${
        nav
          ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+58px+0.75rem)]'
          : 'bottom-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]'
      }`}
    >
      {body}
    </div>
  )
}
