'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useDesktop } from '@/hooks/use-desktop'
import { useWakeLock } from '@/hooks/use-wake-lock'
import { useRestKeeper } from '@/lib/rest'
import { useScrollMemory } from '@/lib/nav'
import { boot, refresh, useData, useStore } from '@/lib/store'
import { activeWorkoutOf, trainingOf } from '@/lib/store/select'
import { DesktopSidebar } from '@/components/desktop/sidebar'
import { BottomNav } from '@/components/ui/bottom-nav'
import { Button } from '@/components/ui/button'
import { ActiveWorkoutView } from '@/views/active-workout'
import { ExercisesClient } from '@/views/exercises-client'
import { ExercisesDesktop } from '@/views/exercises-desktop'
import { HistoryDesktop } from '@/views/history-desktop'
import { HistoryMobile } from '@/views/history'
import { HomeView } from '@/views/home'
import { ProfileView } from '@/views/profile-form'
import { ProgramView } from '@/views/program-client'
import { ProgressClient } from '@/views/progress-client'
import { UnauthedSplash } from '@/views/splash'
import { WorkoutDetail } from '@/views/workout-detail'

/** Oturuma ve adrese göre doğru ekranı yerel veriden çizer. */
export function AppShell() {
  const { status, data, loadFailed } = useStore()
  const pathname = usePathname()
  useScrollMemory()
  useEffect(() => {
    boot()
  }, [])

  const mustLogin = status === 'out' && pathname !== '/'
  useEffect(() => {
    if (mustLogin) window.location.replace('/login')
  }, [mustLogin])

  if (data) return <Screens pathname={pathname} />
  if (status === 'out' && !mustLogin) return <UnauthedSplash />
  if (status !== 'in') return null
  return <FirstLoad failed={loadFailed} />
}

function Screens({ pathname }: { pathname: string }) {
  const data = useData()
  useRestKeeper()
  useWakeLock(pathname === '/workout/active' || !!activeWorkoutOf(data))
  if (pathname === '/workout/active') return <ActiveWorkoutView />
  return (
    <>
      <DesktopSidebar />
      <main className="lg:pl-[224px]">
        <Screen pathname={pathname} />
      </main>
      <BottomNav />
    </>
  )
}

function Screen({ pathname }: { pathname: string }) {
  const training = trainingOf(useData())
  const desktop = useDesktop()
  const id = pathname.match(/^\/workout\/([^/]+)$/)?.[1]
  if (id) return <WorkoutDetail key={id} id={id} />
  switch (pathname) {
    case '/program':
      return <ProgramView />
    case '/progress':
      return <ProgressClient data={training} />
    case '/profile':
      return <ProfileView />
    case '/history':
      return desktop ? <HistoryDesktop data={training} /> : <HistoryMobile data={training} />
    case '/exercises':
      return desktop ? (
        <ExercisesDesktop data={training} />
      ) : (
        <ExercisesClient exercises={training.exercises} muscleGroups={training.muscleGroups} />
      )
    default:
      return <HomeView desktop={desktop} />
  }
}

/** Bu cihazda ilk açılış: veriler bir kez indirilir, sonra bu ekran görünmez. */
function FirstLoad({ failed }: { failed: boolean }) {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-4 px-8 text-center">
      {failed ? (
        <>
          <p className="text-[15px] text-fg-secondary">
            Verilerin indirilemedi. Bağlantını kontrol et.
          </p>
          <Button size="lg" onClick={refresh}>
            Tekrar dene
          </Button>
        </>
      ) : (
        <>
          <div className="h-8 w-8 rounded-full border-2 border-surface-3 border-t-accent-500 animate-spin" />
          <p className="text-[15px] text-fg-tertiary">Verilerin telefona kaydediliyor</p>
        </>
      )}
    </div>
  )
}
