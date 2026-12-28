import { AppShell } from '@/components/app-shell'

/** Tüm ekranlar bu tek statik sayfadan açılır; diğer adresler buraya yönlenir (next.config.ts). */
export default function Page() {
  return <AppShell />
}
