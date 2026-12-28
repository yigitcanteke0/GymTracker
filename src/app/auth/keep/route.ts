import { NextRequest, NextResponse } from 'next/server'

/** Oturum çerezlerini değiştirmeden, uzun ömürlü olarak geri yazar. */
export function POST(request: NextRequest) {
  const res = new NextResponse(null, { status: 204 })
  for (const { name, value } of request.cookies.getAll()) {
    if (/^sb-.+-auth-token(\.\d+)?$/.test(name)) {
      res.cookies.set(name, value, { path: '/', sameSite: 'lax', maxAge: 400 * 86400 })
    }
  }
  return res
}
