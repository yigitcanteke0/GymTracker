// Uygulama kabuğunu telefonda tutar: açılış ve sayfa geçişleri ağ beklemez,
// internet yokken de çalışır. Veriler burada değil, IndexedDB'dedir (src/lib/store).

const CACHE = 'gymtracker-v2'
const SHELL = '/'
const EXTRAS = ['/manifest.webmanifest', '/icon', '/icon1', '/apple-icon', '/favicon.ico']
// Tek kabuktan açılan adresler; /login ve /signup ağdan gelir
const APP = /^\/(program|history|exercises|progress|profile|workout\/[^/]+)?$/

const assetsIn = text =>
  [...new Set(text.match(/(?:\/_next\/)?static\/[^"'\\\s)<>]+\.(?:js|css|woff2?)(?:\?[^"'\\\s)<>&]*)?/g) ?? [])].map(p =>
    p.startsWith('/') ? p : `/_next/${p}`
  )

/** Yeni kabuğu, bütün dosyaları indikten sonra eskisinin yerine koyar. */
async function updateShell() {
  const cache = await caches.open(CACHE)
  const res = await fetch(SHELL, { cache: 'no-store', credentials: 'same-origin' })
  if (!res.ok || res.redirected || !(res.headers.get('content-type') ?? '').includes('text/html'))
    return false
  const html = await res.clone().text()
  // Salon wifi'ının giriş sayfası gibi yabancı yanıtlar kabuk olmasın
  if (!html.includes('/_next/static/')) return false
  const old = await cache.match(SHELL)
  const before = old ? await old.text() : ''
  if (before === html) return false

  const wanted = new Set(assetsIn(html))
  const load = async path => {
    let hit = await cache.match(path)
    if (!hit) {
      hit = await fetch(path)
      if (!hit.ok) throw new Error(path)
      await cache.put(path, hit.clone())
    }
    return hit
  }
  await Promise.all([...wanted].map(load))
  // Yazı tipleri CSS dosyalarının içinden gelir
  for (const css of [...wanted].filter(p => /\.css/.test(p))) {
    const text = await (await load(css)).text()
    for (const [, url] of text.matchAll(/url\(["']?([^"')]+\.woff2?[^"')]*)/g)) {
      const path = new URL(url, new URL(css, self.location.origin)).pathname
      wanted.add(path)
      await load(path)
    }
  }
  await Promise.all(EXTRAS.map(p => cache.add(p).catch(() => {})))
  await cache.put(SHELL, res)

  // Açık sekmeler eski dosyalara hâlâ ihtiyaç duyabilir: bir önceki sürüm kalır
  const keep = new Set([...wanted, ...assetsIn(before), SHELL, ...EXTRAS].map(p => p.split('?')[0]))
  for (const req of await cache.keys()) {
    if (!keep.has(new URL(req.url).pathname)) await cache.delete(req)
  }
  return !!before
}

self.addEventListener('install', event => {
  self.skipWaiting()
  event.waitUntil(
    updateShell().then(async changed => {
      if (!changed) return
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const page of pages) page.postMessage('updated')
    })
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
      await self.clients.claim()
    })()
  )
})

self.addEventListener('message', event => {
  if (event.data !== 'check') return
  event.waitUntil(
    updateShell()
      .then(changed => changed && event.source?.postMessage('updated'))
      .catch(() => {})
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    if (!APP.test(url.pathname)) return
    event.respondWith(
      caches.match(SHELL, { cacheName: CACHE }).then(hit => hit ?? fetch(req))
    )
    return
  }

  // Dosya adları içeriğe göre değişir; bir kez inen dosya bayatlamaz
  if (url.pathname.startsWith('/_next/static/') || EXTRAS.includes(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        const hit = await cache.match(req, { ignoreSearch: true })
        if (hit) return hit
        const res = await fetch(req)
        if (res.ok) cache.put(req, res.clone())
        return res
      })()
    )
  }
})

// Dinlenme bitti (src/app/api/rest). iOS her itişte bildirim gösterilmesini şart koşar.
self.addEventListener('push', event => {
  let text = ''
  try {
    text = event.data?.json().text ?? ''
  } catch {}
  event.waitUntil(
    self.registration.showNotification('Dinlenme bitti', {
      body: text,
      tag: 'rest',
      renotify: true,
      icon: '/icon1',
    })
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      if (page) await page.focus()
      else await self.clients.openWindow('/workout/active')
    })()
  )
})
