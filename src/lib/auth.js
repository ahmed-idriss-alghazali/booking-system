/**
 * auth.js
 * -------
 * Minimal, dependency-free admin session handling.
 *
 * On a successful login the server issues an HMAC-SHA256 signed, expiring token:
 *
 *     base64url(JSON payload) + "." + base64url(HMAC(payload, SESSION_SECRET))
 *
 * The token is stored in an httpOnly cookie. `src/proxy.js` verifies it before any
 * protected page or API route runs, and the sensitive route handlers verify it again
 * (defence in depth, as recommended by the Next.js data-security guide).
 *
 * Secret resolution:
 *   - SESSION_SECRET (>= 32 chars) is always preferred.
 *   - DEMO_MODE=true falls back to a fixed, public demo secret (demo data only!).
 *   - Development (NODE_ENV !== 'production') falls back to a fixed dev secret.
 *   - Production without SESSION_SECRET fails closed: nobody can log in and every
 *     protected route answers 401 / redirects to the login page.
 */

import crypto from 'crypto'

export const SESSION_COOKIE = 'admin_session'
export const SESSION_TTL_SECONDS = 8 * 60 * 60 // 8 hours

const DEMO_SESSION_SECRET = 'demo-only-session-secret-do-not-use-in-production'
const DEV_SESSION_SECRET = 'dev-only-session-secret-set-SESSION_SECRET-in-production'
const MIN_SECRET_LENGTH = 32

export function isDemoMode() {
  return process.env.DEMO_MODE === 'true'
}

export function isProduction() {
  return process.env.NODE_ENV === 'production'
}

/**
 * Returns the secret used to sign sessions, or null when none is configured and
 * we are running in production (fail closed).
 */
export function getSessionSecret() {
  const configured = process.env.SESSION_SECRET
  if (configured && configured.length >= MIN_SECRET_LENGTH) return configured
  if (configured && !isProduction()) {
    console.warn(
      `[auth] SESSION_SECRET is shorter than ${MIN_SECRET_LENGTH} characters. Use a longer random value.`
    )
    return configured
  }
  if (isDemoMode()) return DEMO_SESSION_SECRET
  if (!isProduction()) return DEV_SESSION_SECRET
  return null
}

/** Describes a configuration problem that must block logins, or null when OK. */
export function getAuthConfigError() {
  if (isProduction() && !isDemoMode()) {
    const secret = process.env.SESSION_SECRET
    if (!secret || secret.length < MIN_SECRET_LENGTH) {
      return `SESSION_SECRET must be set (at least ${MIN_SECRET_LENGTH} characters) in production.`
    }
    if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD === 'change-me-in-production') {
      return 'ADMIN_PASSWORD must be set to a non-default value in production.'
    }
  }
  return null
}

function b64url(input) {
  return Buffer.from(input).toString('base64url')
}

function hmac(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url')
}

/** Constant-time string comparison (hashing first so lengths never leak). */
export function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a ?? '')).digest()
  const hb = crypto.createHash('sha256').update(String(b ?? '')).digest()
  return crypto.timingSafeEqual(ha, hb)
}

export function createSessionToken(subject, now = Date.now()) {
  const secret = getSessionSecret()
  if (!secret) throw new Error('SESSION_SECRET is not configured.')
  const iat = Math.floor(now / 1000)
  const payload = b64url(JSON.stringify({ sub: subject, iat, exp: iat + SESSION_TTL_SECONDS }))
  return `${payload}.${hmac(payload, secret)}`
}

/** Returns the decoded payload when the token is authentic and unexpired, else null. */
export function verifySessionToken(token, now = Date.now()) {
  if (!token || typeof token !== 'string') return null
  const secret = getSessionSecret()
  if (!secret) return null

  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payload, signature] = parts
  if (!safeEqual(signature, hmac(payload, secret))) return null

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (!data || typeof data.exp !== 'number') return null
    if (Math.floor(now / 1000) >= data.exp) return null
    return data
  } catch {
    return null
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  }
}

/** True when the request carries a valid admin session cookie. */
export function isAdminRequest(request) {
  const token = request.cookies?.get(SESSION_COOKIE)?.value
  return Boolean(verifySessionToken(token))
}

/**
 * True when the request carries `Authorization: Bearer <CRON_SECRET>`.
 * Lets an external scheduler trigger the daily digest without an admin cookie.
 */
export function hasValidCronSecret(request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) return false
  const header = request.headers.get('authorization') || ''
  return safeEqual(header, `Bearer ${cronSecret}`)
}

/**
 * Route-handler guard. Returns a 401 Response when the request is not an admin,
 * or null when the handler may continue.
 */
export function requireAdmin(request) {
  if (isAdminRequest(request)) return null
  return Response.json({ error: 'Authentication required.' }, { status: 401 })
}
