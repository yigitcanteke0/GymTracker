'use client'

import { usePathname } from 'next/navigation'
import { useLayoutEffect } from 'react'

/**
 * Uygulama içi geçişler. Tüm ekranlar açılışta yüklü olduğundan adres
 * `history` ile değişir (Next.js `usePathname` ile eşitler); ağ isteği yoktur.
 */
const scrolls = new Map<string, number>()
let restore = false

export function navigate(href: string, { replace = false } = {}) {
  scrolls.set(window.location.pathname, window.scrollY)
  restore = false
  if (replace) window.history.replaceState(null, '', href)
  else if (href !== window.location.pathname + window.location.search)
    window.history.pushState(null, '', href)
  else window.scrollTo(0, 0)
}

export function goBack(fallback: string) {
  if (window.history.length > 1) window.history.back()
  else navigate(fallback, { replace: true })
}

/** Yeni ekran baştan, geri dönülen ekran kaldığı yerden açılır. */
export function useScrollMemory() {
  const pathname = usePathname()
  useLayoutEffect(() => {
    window.history.scrollRestoration = 'manual'
    const onPop = () => {
      restore = true
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  useLayoutEffect(() => {
    window.scrollTo(0, restore ? scrolls.get(pathname) ?? 0 : 0)
  }, [pathname])
}

export function Link({
  href,
  onClick,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      onClick={e => {
        onClick?.(e)
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        navigate(href)
      }}
      {...rest}
    />
  )
}
