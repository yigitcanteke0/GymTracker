import { createBrowserClient } from '@supabase/ssr'

/** Zayıf bağlantıda askıda kalan istek sırayı kilitlemesin. */
const timedFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) })

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: timedFetch } }
  )
}
