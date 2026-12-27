'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { applyTheme, currentTheme, toTheme } from '@/lib/theme'

/** Hesapta kayıtlı temayı bu cihaza uygular (girişte ve uygulamaya dönünce). */
export function ThemeSync() {
  useEffect(() => {
    // Açılış betiği yalnızca renkleri kurar; tarayıcı çubuğunu da eşitle
    applyTheme(currentTheme())
    const supabase = createClient()
    const pull = async () => {
      const before = currentTheme()
      const { data } = await supabase.auth.getUser()
      // İstek sürerken kullanıcı temayı değiştirdiyse onun seçimi geçerli
      if (!data.user || currentTheme() !== before) return
      const saved = toTheme(data.user.user_metadata?.theme)
      if (saved !== before) applyTheme(saved)
    }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Geri çağrının içinden auth isteği kilitlenmeye yol açar, dışına al
      if (session && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')) setTimeout(pull)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  return null
}
