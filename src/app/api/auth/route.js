import { NextResponse } from 'next/server'
import {
  SESSION_COOKIE,
  createSessionToken,
  getAuthConfigError,
  isAdminRequest,
  safeEqual,
  sessionCookieOptions,
} from '@/lib/auth'

// GET /api/auth — report whether the caller has a valid admin session.
export async function GET(request) {
  return NextResponse.json({ authenticated: isAdminRequest(request) })
}

// POST /api/auth — log in and issue a signed, expiring session cookie.
export async function POST(request) {
  const configError = getAuthConfigError()
  if (configError) {
    console.error('[auth] Login disabled:', configError)
    return NextResponse.json(
      { success: false, error: 'Admin login is not configured on this server.' },
      { status: 503 }
    )
  }

  let body
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 })
  }
  const { username, password } = body || {}

  const expectedUsername = process.env.ADMIN_USERNAME || 'admin'
  const expectedPassword = process.env.ADMIN_PASSWORD || 'change-me-in-production'

  // Evaluate both comparisons so timing does not reveal which one failed.
  const userOk = safeEqual(username, expectedUsername)
  const passOk = safeEqual(password, expectedPassword)

  if (userOk && passOk) {
    const response = NextResponse.json({ success: true })
    response.cookies.set(SESSION_COOKIE, createSessionToken(expectedUsername), sessionCookieOptions())
    return response
  }

  return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 })
}

// DELETE /api/auth — log out.
export async function DELETE() {
  const response = NextResponse.json({ success: true })
  response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions(), maxAge: 0 })
  return response
}
