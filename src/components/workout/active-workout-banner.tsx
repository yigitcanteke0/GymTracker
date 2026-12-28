'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Play } from 'lucide-react'
import { formatMinutes } from '@/lib/utils'

interface ActiveWorkoutBannerProps {
  workoutName: string | null
  startedAt: string
  setCount: number
}

/** Yarım kalan antrenmana dönüş. */
export function ActiveWorkoutBanner({ workoutName, startedAt, setCount }: ActiveWorkoutBannerProps) {
  // Geçen süre dakikada bir tazelensin
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick(n => n + 1), 60_000)
    return () => clearInterval(id)
  }, [])

  return (
    <Link
      href="/workout/active"
      prefetch
      className="rounded-[18px] p-4 bg-accent-600 text-white flex flex-col gap-4 transition-transform active:scale-[0.99]"
    >
      <span>
        <span className="block text-[14px] text-white/80 tnum" suppressHydrationWarning>
          {formatMinutes(startedAt)} önce başladın, {setCount} set
        </span>
        <span className="block text-[22px] font-semibold tracking-[-0.02em]">
          {workoutName || 'Antrenman'}
        </span>
      </span>
      <span className="h-[52px] rounded-[14px] bg-white text-accent-700 text-[16px] font-semibold flex items-center justify-center gap-2">
        <Play size={16} fill="currentColor" /> Devam et
      </span>
    </Link>
  )
}
