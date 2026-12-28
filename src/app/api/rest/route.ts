import { after, NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendNotification } from 'web-push'

// Dinlenme süresi kadar bekleyip bildirimi gönderir
export const maxDuration = 300

const MAX_REST_MS = 280_000
const PUSH_HOSTS =
  /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/

const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v)

/**
 * Sayaç bittiğinde telefona bildirim yollar. iOS, kapalı uygulamada sayaç
 * çalıştırmadığı için beklemeyi sunucu yapar.
 */
export async function POST(request: NextRequest) {
  const auth = request.headers.get('authorization') ?? ''
  const body = await request.json().catch(() => null)
  const { deviceId, token, remainMs, text, subscription, vapid } = body ?? {}
  if (
    !isUuid(deviceId) ||
    !isUuid(token) ||
    typeof remainMs !== 'number' ||
    !(remainMs >= 0 && remainMs <= MAX_REST_MS) ||
    typeof subscription?.endpoint !== 'string' ||
    typeof vapid?.publicKey !== 'string' ||
    typeof vapid?.privateKey !== 'string'
  ) {
    return new NextResponse(null, { status: 400 })
  }
  // Sunucu yalnızca bilinen bildirim servislerine istek atsın
  const url = URL.canParse(subscription.endpoint) ? new URL(subscription.endpoint) : null
  if (url?.protocol !== 'https:' || !PUSH_HOSTS.test(url.hostname)) {
    return new NextResponse(null, { status: 400 })
  }

  const endAt = Date.now() + remainMs
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: auth } }, auth: { persistSession: false } }
  )
  // Satır güvenliği: geçerli oturum yoksa kayıt oluşmaz
  const { error } = await supabase
    .from('rest_alerts')
    .upsert({ device_id: deviceId, token, updated_at: new Date().toISOString() })
  if (error) return new NextResponse(null, { status: 401 })

  after(async () => {
    await new Promise(r => setTimeout(r, Math.max(0, endAt - Date.now())))
    // Tek adımda sahiplen: atlanan sayaç gönderilmez, aynı sayaç iki kez gitmez
    const { data } = await supabase
      .from('rest_alerts')
      .update({ token: null })
      .eq('device_id', deviceId)
      .eq('token', token)
      .select('device_id')
    if (!data?.length) return
    await sendNotification(
      subscription,
      JSON.stringify({ text: typeof text === 'string' ? text.slice(0, 120) : '' }),
      {
        TTL: 60,
        urgency: 'high',
        timeout: 10_000,
        vapidDetails: {
          subject: 'https://yigitcan-gym.vercel.app',
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
        },
      }
    ).catch(err => console.error('Bildirim gönderilemedi', err?.statusCode, err?.body ?? err))
  })
  return new NextResponse(null, { status: 202 })
}
