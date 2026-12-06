import { NextResponse } from 'next/server'
import { getMeetings } from '@/lib/db'
import { respondToMeetingRequest, getMeetingConfig } from '@/lib/microsoftMeetingService'

export async function GET() {
  try {
    const meetings = getMeetings().sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    )
    const config = getMeetingConfig()
    return NextResponse.json({
      meetings,
      hostEmail: config.hostEmail,
      assistantEmail: config.assistantEmail,
      hostName: config.hostName,
      timezone: config.timezone,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Failed to load meeting requests.' },
      { status: 500 }
    )
  }
}

export async function POST(request) {
  try {
    const body = await request.json()
    const {
      id,
      action,
      token,
      meetingLink = '',
      meetingLocation = '',
      declineReason = '',
    } = body

    if (!id || !['accept', 'decline'].includes(action)) {
      return NextResponse.json(
        { error: 'Meeting ID and valid action ("accept" or "decline") are required.' },
        { status: 400 }
      )
    }

    const result = await respondToMeetingRequest({
      id,
      action,
      token: token || null,
      meetingLink,
      meetingLocation,
      declineReason,
    })

    return NextResponse.json({
      success: true,
      ...result,
    })
  } catch (error) {
    console.error('[POST /api/meet/requests] Error:', error)
    const status =
      error.code === 'SLOT_BUSY'
        ? 409
        : error.code === 'MISSING_DETAILS'
        ? 400
        : error.code === 'NOT_FOUND'
        ? 404
        : error.code === 'FORBIDDEN'
        ? 403
        : 500
    return NextResponse.json(
      { error: error.message || 'Failed to process meeting decision.' },
      { status }
    )
  }
}
