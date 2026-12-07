import { NextResponse } from 'next/server'
import { getAvailableSlotsForDate } from '@/lib/microsoftMeetingService'
import { isAdminRequest } from '@/lib/auth'

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const date = searchParams.get('date')
    // Same-day / next-day slots are only offered to signed-in staff.
    const allowImmediate =
      searchParams.get('allowImmediate') === 'true' && isAdminRequest(request)

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { error: 'Please provide a valid date parameter in YYYY-MM-DD format.' },
        { status: 400 }
      )
    }

    const result = await getAvailableSlotsForDate(date, { allowImmediate })
    return NextResponse.json(result)
  } catch (error) {
    console.error('[GET /api/meet/availability] Error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to check calendar availability.' },
      { status: 500 }
    )
  }
}
