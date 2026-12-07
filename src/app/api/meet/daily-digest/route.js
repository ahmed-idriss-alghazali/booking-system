import { NextResponse } from 'next/server'
import { sendNextDayScheduleToGM } from '@/lib/microsoftMeetingService'
import { isAdminRequest, hasValidCronSecret } from '@/lib/auth'

// Admin session or `Authorization: Bearer <CRON_SECRET>` (also enforced by src/proxy.js).
function denyUnlessAuthorized(request) {
  if (isAdminRequest(request) || hasValidCronSecret(request)) return null
  return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
}

export async function POST(request) {
  const denied = denyUnlessAuthorized(request)
  if (denied) return denied
  try {
    let targetDate = null
    try {
      const body = await request.json()
      if (body?.date) targetDate = body.date
    } catch {
      // Optional body
    }

    const result = await sendNextDayScheduleToGM(targetDate)
    return NextResponse.json({
      success: true,
      ...result,
    })
  } catch (error) {
    console.error('[POST /api/meet/daily-digest] Error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to send next-day schedule digest.' },
      { status: 500 }
    )
  }
}

export async function GET(request) {
  const denied = denyUnlessAuthorized(request)
  if (denied) return denied
  try {
    const { searchParams } = new URL(request.url)
    const date = searchParams.get('date') || null
    const result = await sendNextDayScheduleToGM(date)
    return NextResponse.json({
      success: true,
      ...result,
    })
  } catch (error) {
    console.error('[GET /api/meet/daily-digest] Error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to send next-day schedule digest.' },
      { status: 500 }
    )
  }
}
