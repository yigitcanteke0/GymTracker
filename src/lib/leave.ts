import { clearSnapshot } from '@/lib/active-workout-cache'
import { navigate } from '@/lib/nav'
import { stopRest } from '@/lib/rest'
import { logout } from '@/lib/store'

/** Çıkış yapıp açılış ekranına döner; olmazsa nedenini söyler. */
export async function leaveApp(): Promise<string | null> {
  const error = await logout()
  if (error) return error
  clearSnapshot()
  stopRest()
  navigate('/')
  return null
}
