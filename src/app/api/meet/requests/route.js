import { NextResponse } from 'next/server'
import { getMeetings, getMeetingById, withoutMeetingSecrets } from '@/lib/db'
import {
  respondToMeetingRequest,
  getMeetingConfig,
  isValidMeetingToken,
} from '@/lib/microsoftMeetingService'
import { isAdminRequest } from '@/lib/auth'

/**
 * GET /api/meet/requests
 *  - Admin: every meeting request (action tokens are never returned).
 *  - ?id=&token= (one-click link from the assistant's approval email): only
 *    that single meeting, if the token is valid.
 *  - Anyone else: 401.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const isAdmin = isAdminRequest(request)
    const config = getMeetingConfig()
    const meta = {
      hostEmail: config.hostEmail,
      assistantEmail: config.assistantEmail,
      hostName: config.hostName,
      timezone: config.timezone,
    }

    if (isAdmin) {
      const meetings = getMeetings()
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
        .map(withoutMeetingSecrets)
      return NextResponse.json({ meetings, isAdmin: true, ...meta })
    }

    const id = searchParams.get('id')
    const token = searchParams.get('token')
    const meeting = id ? getMeetingById(id) : null
    if (meeting && isValidMeetingToken(meeting, token)) {
      return NextResponse.json({
        meetings: [withoutMeetingSecrets(meeting)],
        isAdmin: false,
        ...meta,
      })
    }

    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  } catch (error) {
    console.error('[GET /api/meet/requests] Error:', error)
    return NextResponse.json({ error: 'Failed to load meeting requests.' }, { status: 500 })
  }
}

/**
 * POST /api/meet/requests — accept or decline a meeting request.
 * Requires an admin session OR the request's action token.
 */
export async function POST(request) {
  try {
    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const {
      id,
      action,
      token,
      meetingLink = '',
      meetingLocation = '',
      declineReason = '',
    } = body || {}

    if (!id || !['accept', 'decline'].includes(action)) {
      return NextResponse.json(
        { error: 'Meeting ID and valid action ("accept" or "decline") are required.' },
        { status: 400 }
      )
    }

    const result = await respondToMeetingRequest({
      id,
      action,
      token: typeof token === 'string' ? token : null,
      isAdmin: isAdminRequest(request),
      meetingLink: String(meetingLink || ''),
      meetingLocation: String(meetingLocation || ''),
      declineReason: String(declineReason || ''),
    })

    return NextResponse.json({
      success: true,
      ...result,
      meeting: withoutMeetingSecrets(result.meeting),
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
      { error: status === 500 ? 'Failed to process meeting decision.' : error.message },
      { status }
    )
  }
}
