/**
 * proxy.js (Next.js 16 replacement for middleware.js)
 * ----------------------------------------------------
 * Gatekeeper for staff-only pages and API routes. Runs on the Node.js runtime.
 *
 * Protected:
 *   - /admin/**            (except /admin/login)        -> redirect to login
 *   - /meet/manage/**      (unless ?id=&token= from an approval email; the API
 *                           validates that token)        -> redirect to login
 *   - /api/bookings/accept, /reject, /send-custom         -> 401
 *   - PATCH/PUT/DELETE /api/bookings                      -> 401
 *   - /api/meet/daily-digest (admin or CRON_SECRET)       -> 401
 *
 * Mixed routes (/api/bookings GET, /api/meet/requests, /api/meet/book,
 * /api/meet/availability) are public but return less data / refuse privileged
 * options unless the caller is an admin; those checks live in the handlers.
 */

import { NextResponse } from 'next/server'
import { isAdminRequest, hasValidCronSecret } from '@/lib/auth'

const ADMIN_ONLY_API = [
  '/api/bookings/accept',
  '/api/bookings/reject',
  '/api/bookings/send-custom',
]

function startsWithSegment(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(prefix + '/')
}

function unauthorized() {
  return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
}

function redirectToLogin(request) {
  const url = request.nextUrl.clone()
  const next = request.nextUrl.pathname + request.nextUrl.search
  url.pathname = '/admin/login'
  url.search = ''
  url.searchParams.set('next', next)
  return NextResponse.redirect(url)
}

export function proxy(request) {
  const { pathname, searchParams } = request.nextUrl
  const method = request.method.toUpperCase()
  const isAdmin = isAdminRequest(request)

  // ── Pages ────────────────────────────────────────────────────────────────
  if (startsWithSegment(pathname, '/admin')) {
    if (startsWithSegment(pathname, '/admin/login')) {
      // Already signed in? Skip the login form.
      if (isAdmin) return NextResponse.redirect(new URL('/admin', request.url))
      return NextResponse.next()
    }
    return isAdmin ? NextResponse.next() : redirectToLogin(request)
  }

  if (startsWithSegment(pathname, '/meet/manage')) {
    if (isAdmin) return NextResponse.next()
    // One-click links in the assistant's approval email carry id + token.
    // The token itself is verified by /api/meet/requests on every call.
    if (searchParams.get('id') && searchParams.get('token')) return NextResponse.next()
    return redirectToLogin(request)
  }

  // ── API ──────────────────────────────────────────────────────────────────
  if (ADMIN_ONLY_API.some(p => startsWithSegment(pathname, p))) {
    return isAdmin ? NextResponse.next() : unauthorized()
  }

  if (pathname === '/api/bookings' && !['GET', 'HEAD', 'POST', 'OPTIONS'].includes(method)) {
    return isAdmin ? NextResponse.next() : unauthorized()
  }

  if (startsWithSegment(pathname, '/api/meet/daily-digest')) {
    return isAdmin || hasValidCronSecret(request) ? NextResponse.next() : unauthorized()
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/admin',
    '/admin/:path*',
    '/meet/manage',
    '/meet/manage/:path*',
    '/api/bookings',
    '/api/bookings/:path*',
    '/api/meet/:path*',
  ],
}
