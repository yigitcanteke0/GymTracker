import { headers } from 'next/headers'

/** Telefonda masaüstü verisini boşuna çekmemek için kaba ayrım. */
export async function isDesktopRequest(): Promise<boolean> {
  const ua = (await headers()).get('user-agent') ?? ''
  return !/Mobi|iPhone|Android.*Mobile/i.test(ua)
}
