/**
 * instrumentation.js
 * ------------------
 * Runs once when the Next.js server starts. Refuses to boot a production server
 * (outside demo mode) without a strong SESSION_SECRET and a non-default admin
 * password, so a misconfigured deployment never runs with forgeable sessions.
 */

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { getAuthConfigError } = await import('@/lib/auth')
  const error = getAuthConfigError()
  if (error) {
    throw new Error(`[startup] ${error} See .env.example.`)
  }
}
