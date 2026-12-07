import { NextResponse } from 'next/server'
import {
  submitMeetingRequest,
  scheduleMeetingDirectly,
} from '@/lib/microsoftMeetingService'
import { isAdminRequest } from '@/lib/auth'
import { publicMeetingView, withoutMeetingSecrets } from '@/lib/db'

export async function POST(request) {
  try {
    const body = await request.json()
    const {
      name,
      email,
      organization,
      notes,
      date,
      start,
      end,
      meetingType = 'in-person',
      meetingLink = '',
      meetingLocation = '',
      directSchedule = false,
    } = body

    if (!name || !name.trim()) {
      return NextResponse.json(
        { error: 'Please enter the attendee name.' },
        { status: 400 }
      )
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      )
    }

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !start || !end) {
      return NextResponse.json(
        { error: 'Please select a valid date, start time, and end time.' },
        { status: 400 }
      )
    }

    // If Assistant is scheduling directly (immediately confirmed) — admin only
    if (directSchedule) {
      if (!isAdminRequest(request)) {
        return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
      }
      const directResult = await scheduleMeetingDirectly({
        name: name.trim(),
        email: email.trim(),
        organization: organization ? organization.trim() : '',
        notes: notes ? notes.trim() : '',
        date,
        start,
        end,
        meetingType,
        meetingLink,
        meetingLocation,
      })
      return NextResponse.json({
        success: true,
        ...directResult,
        meeting: withoutMeetingSecrets(directResult.meeting),
      })
    }

    // Base URL for the approve/decline links emailed to the assistant. Prefer the
    // configured APP_BASE_URL so a forged Origin header cannot redirect the
    // one-time action token to another site.
    const origin = (process.env.APP_BASE_URL || request.nextUrl.origin).replace(/\/+$/, '')

    const result = await submitMeetingRequest({
      name: name.trim(),
      email: email.trim(),
      organization: organization ? organization.trim() : '',
      notes: notes ? notes.trim() : '',
      date,
      start,
      end,
      meetingType,
      baseUrl: origin,
    })

    // Never echo the action token (it authorises approve/decline) or internal IDs.
    return NextResponse.json({
      success: true,
      meeting: publicMeetingView(result.meeting),
    })
  } catch (error) {
    console.error('[POST /api/meet/book] Error:', error)
    const status =
      error.code === 'SLOT_BUSY'
        ? 409
        : error.code === 'INVALID_DURATION' || error.code === 'MISSING_DETAILS'
        ? 400
        : 500
    return NextResponse.json(
      {
        error:
          error.message ||
          'Unable to process the meeting request. Please try another time range.',
      },
      { status }
    )
  }
}
