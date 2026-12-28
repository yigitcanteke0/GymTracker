'use client'

import { Link } from '@/lib/nav'
import { useState } from 'react'
import { usePathname } from 'next/navigation'
import {
  CalendarDays,
  Dumbbell,
  History,
  Home,
  LogOut,
  TrendingUp,
  User,
} from 'lucide-react'
import { leaveApp } from '@/lib/leave'
import { cn } from '@/lib/utils'

const ITEMS = [
  { href: '/', icon: Home, label: 'Ana sayfa' },
  { href: '/program', icon: CalendarDays, label: 'Program' },
  { href: '/progress', icon: TrendingUp, label: 'Gelişim' },
  { href: '/history', icon: History, label: 'Geçmiş' },
  { href: '/exercises', icon: Dumbbell, label: 'Hareketler' },
]

const row =
  'h-10 px-3 rounded-[11px] flex items-center gap-3 text-[14px] font-semibold tracking-[-0.005em] transition-colors focus-visible:outline-2 focus-visible:outline-accent-400'

export function DesktopSidebar() {
  const pathname = usePathname()
  const [error, setError] = useState('')
  const logout = async () => setError((await leaveApp()) ?? '')

  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 z-[20] w-[224px] flex-col px-3 py-5 bg-sidebar border-r border-border">
      <Link href="/" className="flex items-center gap-2.5 px-3 mb-7">
        <span className="h-8 w-8 rounded-[10px] bg-accent-600 flex items-center justify-center">
          <Dumbbell size={16} strokeWidth={2.4} />
        </span>
        <span className="text-[16px] font-semibold tracking-[-0.015em]">GymTracker</span>
      </Link>
      <nav className="flex flex-col gap-1">
        {ITEMS.map(({ href, icon: Icon, label }) => {
          const on = pathname === href
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? 'page' : undefined}
              className={cn(
                row,
                on ? 'bg-accent-600 text-white' : 'text-fg-secondary hover:bg-surface-3'
              )}
            >
              <Icon size={17} /> {label}
            </Link>
          )
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-1">
        <Link
          href="/profile"
          className={cn(
            row,
            pathname === '/profile'
              ? 'bg-accent-600 text-white'
              : 'text-fg-tertiary hover:bg-surface-3 hover:text-fg-secondary'
          )}
        >
          <User size={17} /> Profil
        </Link>
        <button
          onClick={logout}
          className={cn(row, 'text-fg-tertiary hover:bg-surface-3 hover:text-fg-secondary')}
        >
          <LogOut size={17} /> Çıkış yap
        </button>
        {error && (
          <p role="alert" className="px-3 text-[13px] text-red-400">
            {error}
          </p>
        )}
      </div>
    </aside>
  )
}
