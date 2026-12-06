import { NextResponse } from 'next/server'
import { sendNextDayScheduleToGM } from '@/lib/microsoftMeetingService'

export async function POST(request) {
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
