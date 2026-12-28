import { createClient } from '@/lib/supabase/server'
import { DesktopSidebar } from '@/components/desktop/sidebar'
import { BottomNav } from '@/components/ui/bottom-nav'

/** Giriş yapılmış sayfalar: geniş ekranda sol menü, telefonda alt menü. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  // Yalnızca görünüm kararı; erişim denetimi proxy.ts ve RLS'te
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return children

  return (
    <>
      <DesktopSidebar />
      <div className="lg:pl-[224px]">{children}</div>
      <BottomNav />
    </>
  )
}
