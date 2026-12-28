import { useSyncExternalStore } from 'react'

const query = () => window.matchMedia('(min-width: 1024px)')

/** Tailwind `lg` ile aynı sınır; yalnızca gereken arayüz çizilsin. */
export function useDesktop(): boolean {
  return useSyncExternalStore(
    onChange => {
      const q = query()
      q.addEventListener('change', onChange)
      return () => q.removeEventListener('change', onChange)
    },
    () => query().matches,
    () => false
  )
}
