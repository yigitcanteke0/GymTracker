'use client'

import { Link } from '@/lib/nav'
import { usePathname } from 'next/navigation'
import { ClipboardList, Dumbbell, History, Home, User } from 'lucide-react'
import { cn } from '@/lib/utils'

const TABS = [
  { href: '/', icon: Home, label: 'Ana sayfa' },
  { href: '/program', icon: ClipboardList, label: 'Program' },
  { href: '/history', icon: History, label: 'Geçmiş' },
  { href: '/exercises', icon: Dumbbell, label: 'Hareketler' },
  { href: '/profile', icon: User, label: 'Profil' },
]

/** Telefonda sabit alt menü. Antrenman ayrıntısında yerini sayfanın geri düğmesi alır. */
export function BottomNav() {
  const pathname = usePathname()
  if (pathname.startsWith('/workout')) return null

  return (
    <nav
      aria-label="Ana menü"
      className="lg:hidden fixed inset-x-0 bottom-0 z-[40] bg-sidebar border-t border-border pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="grid grid-cols-5 h-[58px] max-w-lg mx-auto">
        {TABS.map(({ href, icon: Icon, label }) => {
          const on = pathname === href
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:bg-surface-3',
                on ? 'text-fg' : 'text-fg-tertiary'
              )}
            >
              <Icon size={21} strokeWidth={on ? 2.4 : 1.9} />
              {label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
