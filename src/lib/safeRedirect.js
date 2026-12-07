/**
 * Decide where to send a staff member after login.
 *
 * `next` comes from the query string, so it is attacker-controlled. Prefix
 * checks are not enough: browsers treat `/\evil.example` like `//evil.example`.
 * Instead, resolve the value against our own origin, require the origin to be
 * unchanged, and only allow the staff areas that actually redirect to login.
 */
const ALLOWED_PREFIXES = ['/admin', '/meet/manage']
const FALLBACK = '/admin'

function underPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(prefix + '/')
}

export function safeNextPath(next, origin) {
  if (typeof next !== 'string' || next === '') return FALLBACK
  // Backslashes and control characters have no business in a path we issue.
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return FALLBACK
  if (!next.startsWith('/') || next.startsWith('//')) return FALLBACK
  let url
  try {
    url = new URL(next, origin)
  } catch {
    return FALLBACK
  }
  if (url.origin !== new URL(origin).origin) return FALLBACK
  if (!ALLOWED_PREFIXES.some((p) => underPrefix(url.pathname, p))) return FALLBACK
  if (underPrefix(url.pathname, '/admin/login')) return FALLBACK
  return url.pathname + url.search + url.hash
}
