import { accessToken, disarmRestAlert } from '@/lib/store'

/**
 * Uygulama kapalıyken dinlenme bitişini haber veren bildirim.
 * Bildirim anahtarı her cihazda üretilir ve yalnızca o cihazda saklanır.
 */
const KEY = 'gymtracker.push'

interface Device {
  deviceId: string
  publicKey: string
  privateKey: string
}

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

function savedDevice(): Device | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

async function device(): Promise<Device> {
  const saved = savedDevice()
  if (saved) return saved
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])
  const made: Device = {
    deviceId: crypto.randomUUID(),
    publicKey: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
    privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!,
  }
  localStorage.setItem(KEY, JSON.stringify(made))
  return made
}

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function subscribe({ publicKey }: Device): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready
  const current = await pushManager.getSubscription()
  if (current) {
    const key = current.options.applicationServerKey
    if (key && b64url(key) === publicKey) return current
    await current.unsubscribe()
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
}

// Kurma ve iptal istekleri verildikleri sırayla gitsin
let chain: Promise<unknown> = Promise.resolve()
const inOrder = (work: () => Promise<unknown>) => {
  chain = chain.then(work).catch(() => {})
}

/**
 * `current` yanlış dönerse (sayaç atlandıysa) istek hiç gönderilmez. Bağlantı
 * yoksa `onFail` çağrılır.
 */
export function armPush(
  endsAt: number,
  text: string,
  current: () => boolean,
  onFail: () => void
) {
  if (!pushSupported() || Notification.permission !== 'granted') return
  const send = async () => {
    const me = await device()
    const subscription = await subscribe(me)
    const token = await accessToken(6 * 60)
    const remainMs = endsAt - Date.now()
    if (remainMs < 0 || !current()) return
    if (!token) throw new Error('Oturum yok')
    const res = await fetch('/api/rest', {
      method: 'POST',
      keepalive: true,
      signal: AbortSignal.timeout(15_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        deviceId: me.deviceId,
        token: crypto.randomUUID(),
        remainMs,
        text,
        subscription,
        vapid: { publicKey: me.publicKey, privateKey: me.privateKey },
      }),
    })
    if (!res.ok) throw new Error(`Bildirim kurulamadı: ${res.status}`)
  }
  inOrder(() => send().catch(onFail))
}

export function disarmPush() {
  const me = savedDevice()
  if (!me || !pushSupported() || Notification.permission !== 'granted') return
  inOrder(() => disarmRestAlert(me.deviceId))
}

/** Uygulamaya dönülünce ekranda kalan bildirimi kaldırır. */
export async function clearRestNotification() {
  if (!pushSupported()) return
  const reg = await navigator.serviceWorker.getRegistration()
  for (const n of (await reg?.getNotifications({ tag: 'rest' })) ?? []) n.close()
}
