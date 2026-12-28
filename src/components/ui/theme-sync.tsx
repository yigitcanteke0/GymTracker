'use client'

import { useEffect } from 'react'
import { applyTheme, currentTheme, toTheme } from '@/lib/theme'
import { useStore } from '@/lib/store'

/** Hesapta kayıtlı temayı bu cihaza uygular (başka cihazda değişmiş olabilir). */
export function ThemeSync() {
  const { data } = useStore()
  const saved = data ? toTheme(data.meta.theme) : null
  useEffect(() => {
    // Açılış betiği yalnızca renkleri kurar; tarayıcı çubuğunu da eşitle
    applyTheme(saved ?? currentTheme())
  }, [saved])
  return null
}
