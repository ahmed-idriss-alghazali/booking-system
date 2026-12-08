/**
 * microsoftMeetingService.js
 * --------------------------
 * Standalone Meeting Request, Assistant Confirmation & Daily Digest Service.
 *
 * Key Rules:
 *   - GM Outlook Calendar checked & booked: configured host mailbox
 *   - Confirmation & Approval emails go to Assistant: configured assistant mailbox
 *   - Current day (today), Next day (tomorrow), and Fridays are ALWAYS busy/blocked for public requests
 *   - Visitors choose Online or In-Person:
 *       * Online -> Assistant provides the meeting link upon confirmation
 *       * In-Person -> Assistant states the meeting place/location upon confirmation
 *   - Assistant can also schedule meetings directly (immediately approved)
 *   - Every day at 4:45 PM (16:45 local time), an email is sent to the host mailbox
 *     with the full schedule for the next day.
 */

import crypto from 'crypto'
import { getMeetings, getMeetingById, saveMeeting, updateMeeting } from '@/lib/db'
import { sendCustomEmail } from '@/lib/emailService'
import { safeEqual } from '@/lib/auth'

const DEMO_MODE = process.env.DEMO_MODE === 'true'

/** True when `token` matches the meeting's stored action token (constant time). */
export function isValidMeetingToken(meeting, token) {
  if (!meeting || !meeting.actionToken || !token || typeof token !== 'string') return false
  return safeEqual(token, meeting.actionToken)
}

let cachedToken = null
let tokenExpiresAt = 0

export function getMeetingConfig() {
  const hostEmail =
    process.env.MS365_MEETING_HOST_EMAIL || process.env.MS365_EMAIL || 'host@example.com'
  const assistantEmail =
    process.env.MS365_ASSISTANT_EMAIL || 'assistant@example.com'

  const hostName = process.env.MEETING_HOST_NAME || 'General Manager'
  const hostTitle = process.env.MEETING_HOST_TITLE || 'Schedule a Meeting'
  const timezone = process.env.MEETING_TIMEZONE || 'UTC'
  const startHour = parseInt(process.env.MEETING_START_HOUR || '8', 10)
  const endHour = parseInt(process.env.MEETING_END_HOUR || '18', 10)
  const stepMins = 30
  // Fridays (5) are always busy/excluded. Allowed workDays: Sun(0), Mon(1), Tue(2), Wed(3), Thu(4), Sat(6)
  const workDaysRaw = process.env.MEETING_WORK_DAYS || '0,1,2,3,4,6'
  const workDays = workDaysRaw
    .split(',')
    .map(d => parseInt(d.trim(), 10))
    .filter(d => !Number.isNaN(d) && d !== 5) // Never allow Friday (5)

  const hasAzureCreds = DEMO_MODE || Boolean(
    process.env.AZURE_TENANT_ID &&
      process.env.AZURE_CLIENT_ID &&
      process.env.AZURE_CLIENT_SECRET &&
      hostEmail
  )

  const hasSharePointConfig = DEMO_MODE || Boolean(
    process.env.SHAREPOINT_SITE_ID && process.env.SHAREPOINT_LIST_ID
  )

  return {
    hostEmail,
    assistantEmail,
    hostName,
    hostTitle,
    timezone,
    startHour,
    endHour,
    stepMins,
    workDays,
    hasAzureCreds,
    hasSharePointConfig,
  }
}

/**
 * Helper to get Today, Tomorrow, and DayAfterTomorrow strings (YYYY-MM-DD) in target timezone.
 */
export function getRelativeDatesInTimezone(timezone = 'UTC') {
  const nowInTz = new Date(
    new Date().toLocaleString('en-US', { timeZone: timezone })
  )
  const toYMD = d =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-')

  const todayDate = new Date(
    nowInTz.getFullYear(),
    nowInTz.getMonth(),
    nowInTz.getDate()
  )
  const tomorrowDate = new Date(todayDate)
  tomorrowDate.setDate(tomorrowDate.getDate() + 1)

  const dayAfterTomorrowDate = new Date(todayDate)
  dayAfterTomorrowDate.setDate(dayAfterTomorrowDate.getDate() + 2)

  return {
    nowInTz,
    todayStr: toYMD(todayDate),
    tomorrowStr: toYMD(tomorrowDate),
    minPublicBookableDateStr: toYMD(dayAfterTomorrowDate),
  }
}

/**
 * Acquire OAuth2 access token from Azure AD using client_credentials grant.
 */
async function getGraphAccessToken() {
  const tenantId = process.env.AZURE_TENANT_ID
  const clientId = process.env.AZURE_CLIENT_ID
  const clientSecret = process.env.AZURE_CLIENT_SECRET

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      'Missing Azure AD credentials (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET).'
    )
  }

  if (cachedToken && Date.now() < tokenExpiresAt - 60000) {
    return cachedToken
  }

  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`Azure AD token error (${response.status}): ${errText}`)
  }

  const data = await response.json()
  cachedToken = data.access_token
  tokenExpiresAt = Date.now() + data.expires_in * 1000
  return cachedToken
}

/**
 * Generate 30-min base intervals for the day.
 */
export function generateDaySlots({ startHour = 8, endHour = 18, stepMins = 30 }) {
  const slots = []
  let currentMinutes = startHour * 60
  const endMinutes = endHour * 60

  while (currentMinutes + stepMins <= endMinutes) {
    const startH = String(Math.floor(currentMinutes / 60)).padStart(2, '0')
    const startM = String(currentMinutes % 60).padStart(2, '0')
    const nextMinutes = currentMinutes + stepMins
    const endH = String(Math.floor(nextMinutes / 60)).padStart(2, '0')
    const endM = String(nextMinutes % 60).padStart(2, '0')

    slots.push({
      start: `${startH}:${startM}`,
      end: `${endH}:${endM}`,
    })

    currentMinutes = nextMinutes
  }

  return slots
}

export function timeToMinutes(timeStr) {
  const [h, m] = String(timeStr || '00:00').split(':').map(Number)
  return h * 60 + m
}

export function formatDurationLabel(startStr, endStr) {
  const diffMins = timeToMinutes(endStr) - timeToMinutes(startStr)
  if (diffMins <= 0) return ''
  const hours = Math.floor(diffMins / 60)
  const mins = diffMins % 60
  if (hours === 0) return `${mins} mins`
  if (mins === 0) return hours === 1 ? '1 hour' : `${hours} hours`
  return `${hours}.5 hours`
}

function getBusyMinutesRangeForDate(eventStartStr, eventEndStr, targetDateStr) {
  const cleanStart = eventStartStr.slice(0, 19)
  const cleanEnd = eventEndStr.slice(0, 19)

  const dayStartStr = `${targetDateStr}T00:00:00`
  const dayEndStr = `${targetDateStr}T23:59:59`

  if (cleanEnd <= dayStartStr || cleanStart >= dayEndStr) {
    return null
  }

  const effectiveStart = cleanStart < dayStartStr ? '00:00' : cleanStart.slice(11, 16)
  const effectiveEnd = cleanEnd > dayEndStr ? '24:00' : cleanEnd.slice(11, 16)

  const startMins = timeToMinutes(effectiveStart)
  const endMins = effectiveEnd === '24:00' ? 1440 : timeToMinutes(effectiveEnd)

  if (endMins <= startMins) return null
  return { startMins, endMins }
}

/**
 * Fetch busy intervals & raw events from Microsoft Outlook Calendar for a specific date (YYYY-MM-DD).
 */
export async function fetchOutlookEventsForDate(dateStr, config = getMeetingConfig()) {
  if (DEMO_MODE) {
    // Demo: pretend the calendar is connected but expose no external events.
    // Availability is then driven by the locally stored demo meetings.
    return {
      events: [],
      intervals: [],
      graphConnected: true,
      graphWarning: null,
      demoMode: true,
    }
  }

  if (!config.hasAzureCreds) {
    return {
      events: [],
      intervals: [],
      graphConnected: false,
      graphWarning: 'Azure AD credentials not configured.',
    }
  }

  try {
    const token = await getGraphAccessToken()
    const startDateTime = `${dateStr}T00:00:00`
    const endDateTime = `${dateStr}T23:59:59`

    const calendarViewUrl =
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.hostEmail)}/calendarView` +
      `?startDateTime=${encodeURIComponent(startDateTime)}` +
      `&endDateTime=${encodeURIComponent(endDateTime)}` +
      `&$select=subject,start,end,showAs,isCancelled,isAllDay,location,onlineMeeting,attendees,bodyPreview&$top=100`

    const response = await fetch(calendarViewUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Prefer: `outlook.timezone="${config.timezone}"`,
      },
      cache: 'no-store',
    })

    if (response.ok) {
      const data = await response.json()
      const rawEvents = (data.value || []).filter(ev => !ev.isCancelled)
      const intervals = []

      for (const ev of rawEvents) {
        if (ev.showAs === 'free') continue

        const range = getBusyMinutesRangeForDate(
          ev.start?.dateTime || '',
          ev.end?.dateTime || '',
          dateStr
        )
        if (range) {
          intervals.push(range)
        }
      }

      return { events: rawEvents, intervals, graphConnected: true }
    }

    const errText = await response.text()
    return {
      events: [],
      intervals: [],
      graphConnected: false,
      graphWarning: `Outlook Calendar query returned HTTP ${response.status}: ${errText}`,
    }
  } catch (err) {
    console.error('[MicrosoftMeetingService] Error querying Outlook availability:', err.message)
    return {
      events: [],
      intervals: [],
      graphConnected: false,
      graphWarning: err.message,
    }
  }
}

/**
 * Get all 30-min base slots for a given date ("YYYY-MM-DD") with real-time availability.
 * Rules:
 *   - Fridays (dayOfWeek === 5) are ALWAYS busy.
 *   - Current day (todayStr) and Next day (tomorrowStr) are ALWAYS busy for public requests
 *     (unless opts.allowImmediate === true, used when the Assistant schedules directly or approves).
 */
export async function getAvailableSlotsForDate(dateStr, opts = {}) {
  const config = getMeetingConfig()
  const allSlots = generateDaySlots(config)

  const [year, month, day] = dateStr.split('-').map(Number)
  const dateObj = new Date(year, month - 1, day)
  const dayOfWeek = dateObj.getDay()
  const isFriday = dayOfWeek === 5
  const isWorkDay = !isFriday && config.workDays.includes(dayOfWeek)

  const { todayStr, tomorrowStr, minPublicBookableDateStr, nowInTz } =
    getRelativeDatesInTimezone(config.timezone)
  const nowMinutes = nowInTz.getHours() * 60 + nowInTz.getMinutes()

  // Current day and next day are always marked busy for public visitors
  const isBlockedCurrentOrNextDay =
    !opts.allowImmediate && (dateStr === todayStr || dateStr === tomorrowStr)

  const { intervals: outlookBusy, graphConnected, graphWarning } =
    await fetchOutlookEventsForDate(dateStr, config)

  const localMeetings = getMeetings().filter(
    m =>
      m.date === dateStr &&
      m.id !== opts.excludeMeetingId &&
      m.status !== 'declined' &&
      m.status !== 'cancelled'
  )

  const localBusy = localMeetings.map(m => ({
    startMins: timeToMinutes(m.start),
    endMins: timeToMinutes(m.end),
    status: m.status,
  }))

  const allBusyIntervals = [...outlookBusy, ...localBusy]

  const slots = allSlots.map(slot => {
    const slotStart = timeToMinutes(slot.start)
    const slotEnd = timeToMinutes(slot.end)

    if (dateStr < todayStr) {
      return { ...slot, available: false, reason: 'past' }
    }

    if (isFriday || !isWorkDay) {
      return { ...slot, available: false, reason: 'busy' }
    }

    if (isBlockedCurrentOrNextDay) {
      return { ...slot, available: false, reason: 'busy' }
    }

    if (dateStr === todayStr && slotStart <= nowMinutes + 15) {
      return { ...slot, available: false, reason: 'past' }
    }

    const overlappingBusy = allBusyIntervals.find(
      b => slotStart < b.endMins && slotEnd > b.startMins
    )

    return {
      ...slot,
      available: !overlappingBusy,
      reason: overlappingBusy
        ? overlappingBusy.status === 'pending'
          ? 'pending'
          : 'busy'
        : 'available',
    }
  })

  return {
    date: dateStr,
    isWorkDay: isWorkDay && !isBlockedCurrentOrNextDay,
    isFriday,
    isBlockedCurrentOrNextDay,
    todayStr,
    tomorrowStr,
    minPublicBookableDateStr,
    slots,
    graphConnected,
    graphWarning: graphWarning || null,
    config: {
      hostEmail: config.hostEmail,
      assistantEmail: config.assistantEmail,
      hostName: config.hostName,
      hostTitle: config.hostTitle,
      timezone: config.timezone,
      startHour: config.startHour,
      endHour: config.endHour,
      stepMins: config.stepMins,
      workDays: config.workDays,
    },
  }
}

/**
 * Verify that an entire [start, end] time range is continuously available.
 */
async function verifyTimeRangeAvailable(
  dateStr,
  startStr,
  endStr,
  { excludeMeetingId = null, allowImmediate = false } = {}
) {
  const startMins = timeToMinutes(startStr)
  const endMins = timeToMinutes(endStr)

  if (endMins <= startMins || endMins - startMins < 30) {
    const err = new Error('Meeting duration must be at least 30 minutes.')
    err.code = 'INVALID_DURATION'
    throw err
  }

  const availability = await getAvailableSlotsForDate(dateStr, {
    excludeMeetingId,
    allowImmediate,
  })
  const requiredSlots = availability.slots.filter(s => {
    const sStart = timeToMinutes(s.start)
    const sEnd = timeToMinutes(s.end)
    return sStart >= startMins && sEnd <= endMins
  })

  const expectedSlotCount = (endMins - startMins) / 30
  if (
    requiredSlots.length !== expectedSlotCount ||
    requiredSlots.some(s => !s.available)
  ) {
    const err = new Error(
      'The selected time range overlaps with a busy or unavailable period on the calendar.'
    )
    err.code = 'SLOT_BUSY'
    throw err
  }

  return availability
}

/**
 * Create an event on the host mailbox's Outlook Calendar.
 * Includes the Assistant's provided Online Meeting Link or In-Person Location.
 */
async function createOutlookCalendarEvent({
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
  config,
}) {
  if (DEMO_MODE) {
    const demoId = 'demo-evt-' + Date.now()
    return {
      eventId: demoId,
      webLink: null,
      teamsJoinUrl:
        meetingType === 'online'
          ? meetingLink || `https://teams.microsoft.com/l/meetup-join/${demoId}`
          : meetingLink || null,
      demoMode: true,
    }
  }

  const token = await getGraphAccessToken()
  const eventsUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.hostEmail)}/events`

  const typeBadge = meetingType === 'online' ? '[Online]' : '[In-Person]'
  const subject = organization
    ? `${typeBadge} Meeting with ${name} (${organization})`
    : `${typeBadge} Meeting with ${name}`

  const durationLabel = formatDurationLabel(start, end)
  const locationDisplay =
    meetingType === 'online'
      ? meetingLink || 'Online Meeting'
      : meetingLocation || 'In-Person'

  const bodyHtml = `
    <div style="font-family: Arial, sans-serif; color: #18181b; line-height: 1.6;">
      <h3 style="margin-bottom: 12px; color: #18181b;">Confirmed Meeting (${escapeHtml(
        meetingType === 'online' ? 'Online' : 'In-Person'
      )})</h3>
      <table cellpadding="6" cellspacing="0" style="border-collapse: collapse;">
        <tr>
          <td style="font-weight: bold; color: #71717a;">Guest Name:</td>
          <td>${escapeHtml(name)}</td>
        </tr>
        <tr>
          <td style="font-weight: bold; color: #71717a;">Organization:</td>
          <td>${escapeHtml(organization || 'Not specified')}</td>
        </tr>
        <tr>
          <td style="font-weight: bold; color: #71717a;">Email:</td>
          <td><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></td>
        </tr>
        <tr>
          <td style="font-weight: bold; color: #71717a;">Date &amp; Time:</td>
          <td>${escapeHtml(date)} &bull; ${escapeHtml(start)} – ${escapeHtml(end)} (${escapeHtml(durationLabel)}, ${escapeHtml(config.timezone)})</td>
        </tr>
        <tr>
          <td style="font-weight: bold; color: #71717a;">Meeting Type:</td>
          <td><strong>${escapeHtml(meetingType === 'online' ? 'Online Meeting' : 'In-Person Meeting')}</strong></td>
        </tr>
        ${
          meetingType === 'online' && meetingLink
            ? `<tr>
                <td style="font-weight: bold; color: #71717a;">Meeting Link:</td>
                <td><a href="${escapeHtml(meetingLink)}">${escapeHtml(meetingLink)}</a></td>
              </tr>`
            : ''
        }
        ${
          meetingType === 'in-person' && meetingLocation
            ? `<tr>
                <td style="font-weight: bold; color: #71717a;">Location / Place:</td>
                <td><strong>${escapeHtml(meetingLocation)}</strong></td>
              </tr>`
            : ''
        }
        ${
          notes
            ? `<tr>
                <td style="font-weight: bold; color: #71717a; vertical-align: top;">Topic / Notes:</td>
                <td>${escapeHtml(notes)}</td>
              </tr>`
            : ''
        }
      </table>
    </div>
  `

  const attendees = []
  if (email) {
    attendees.push({
      emailAddress: { address: email, name },
      type: 'required',
    })
  }
  if (config.assistantEmail) {
    attendees.push({
      emailAddress: { address: config.assistantEmail, name: 'Executive Assistant' },
      type: 'optional',
    })
  }

  const payload = {
    subject,
    body: {
      contentType: 'HTML',
      content: bodyHtml,
    },
    start: {
      dateTime: `${date}T${start}:00`,
      timeZone: config.timezone,
    },
    end: {
      dateTime: `${date}T${end}:00`,
      timeZone: config.timezone,
    },
    location: {
      displayName: locationDisplay,
    },
    showAs: 'busy',
    attendees,
  }

  // If online and no custom link was pasted, let Teams auto-generate one as fallback
  if (meetingType === 'online' && !meetingLink) {
    payload.isOnlineMeeting = true
    payload.onlineMeetingProvider = 'teamsForBusiness'
  }

  const response = await fetch(eventsUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: `outlook.timezone="${config.timezone}"`,
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`Outlook Calendar event error (${response.status}): ${errText}`)
  }

  const createdEvent = await response.json()
  return {
    eventId: createdEvent.id,
    webLink: createdEvent.webLink || null,
    teamsJoinUrl: meetingLink || createdEvent.onlineMeeting?.joinUrl || null,
  }
}

/**
 * Create or update a record in the SharePoint List via Microsoft Graph API.
 */
async function syncSharePointListItem({
  existingItemId = null,
  statusLabel = 'Pending',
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
}) {
  if (DEMO_MODE) {
    // Demo: no SharePoint tenant configured — report success without calling Graph.
    return { saved: true, itemId: existingItemId || 'demo-sp-' + Date.now(), demoMode: true }
  }

  const siteId = process.env.SHAREPOINT_SITE_ID
  const listId = process.env.SHAREPOINT_LIST_ID

  if (!siteId || !listId) {
    return { saved: false, itemId: existingItemId }
  }

  const token = await getGraphAccessToken()
  const durationLabel = formatDurationLabel(start, end)
  const modeInfo =
    meetingType === 'online'
      ? `Online${meetingLink ? `: ${meetingLink}` : ''}`
      : `In-Person${meetingLocation ? `: ${meetingLocation}` : ''}`

  const summaryParts = [
    `[${statusLabel.toUpperCase()}]`,
    `${date} (${start}–${end}, ${durationLabel})`,
    modeInfo,
    name,
    organization ? `Org: ${organization}` : null,
    email,
    notes ? `Note: ${notes}` : null,
  ].filter(Boolean)
  const compactTitle = summaryParts.join(' | ').slice(0, 255)

  if (existingItemId) {
    const fieldsUrl = `https://graph.microsoft.com/v1.0/sites/${encodeURIComponent(siteId)}/lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(existingItemId)}/fields`
    const patchRes = await fetch(fieldsUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ Title: compactTitle }),
    })

    if (patchRes.ok) {
      return { saved: true, itemId: existingItemId }
    }
  }

  const listItemsUrl = `https://graph.microsoft.com/v1.0/sites/${encodeURIComponent(siteId)}/lists/${encodeURIComponent(listId)}/items`
  const response = await fetch(listItemsUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: { Title: compactTitle } }),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`SharePoint List error (${response.status}): ${errText}`)
  }

  const itemData = await response.json()
  return { saved: true, itemId: itemData.id }
}

/**
 * Public Visitor Step 1: Submit a Meeting Request (Pending Assistant Approval).
 * Emails go to the assistant mailbox for approval & link/location entry.
 */
export async function submitMeetingRequest({
  name,
  email,
  organization = '',
  notes = '',
  date,
  start,
  end,
  meetingType = 'in-person', // 'online' | 'in-person'
  baseUrl = 'http://localhost:3000',
}) {
  const config = getMeetingConfig()
  const normalizedType = meetingType === 'online' ? 'online' : 'in-person'

  // Enforce public booking rules (Today, Tomorrow, and Fridays are blocked, plus Outlook busy slots)
  await verifyTimeRangeAvailable(date, start, end, { allowImmediate: false })

  const actionToken = crypto.randomBytes(16).toString('hex')
  const durationLabel = formatDurationLabel(start, end)

  let sharePointResult = { saved: false, itemId: null, warning: null }
  if (config.hasAzureCreds && config.hasSharePointConfig) {
    try {
      const sp = await syncSharePointListItem({
        statusLabel: 'Pending',
        name,
        email,
        organization,
        notes,
        date,
        start,
        end,
        meetingType: normalizedType,
      })
      sharePointResult = { ...sp, warning: null }
    } catch (err) {
      console.error('[MicrosoftMeetingService] SharePoint pending log warning:', err.message)
      sharePointResult.warning = err.message
    }
  }

  const savedRequest = saveMeeting({
    name,
    email,
    organization,
    notes,
    date,
    start,
    end,
    meetingType: normalizedType,
    meetingLink: '',
    meetingLocation: '',
    durationLabel,
    timezone: config.timezone,
    actionToken,
    sharePointItemId: sharePointResult.itemId,
    status: 'pending',
  })

  const reviewUrl = `${baseUrl}/meet/manage?id=${encodeURIComponent(savedRequest.id)}&token=${encodeURIComponent(actionToken)}`
  const declineUrl = `${baseUrl}/meet/manage?id=${encodeURIComponent(savedRequest.id)}&action=decline&token=${encodeURIComponent(actionToken)}`

  // Send notification email to Executive Assistant (the assistant mailbox)
  if (config.hasAzureCreds) {
    try {
      await sendCustomEmail({
        to: config.assistantEmail,
        subject: `[Action Required] ${normalizedType === 'online' ? 'Online' : 'In-Person'} Meeting Request: ${name} — ${date} (${start}–${end})`,
        html: buildAssistantApprovalRequestEmailHtml({
          name,
          email,
          organization,
          notes,
          date,
          start,
          end,
          meetingType: normalizedType,
          durationLabel,
          timezone: config.timezone,
          hostName: config.hostName,
          reviewUrl,
          declineUrl,
        }),
      })
    } catch (err) {
      console.warn('[MicrosoftMeetingService] Assistant notification email notice:', err.message)
    }

    // Send "Request Received / Pending Approval" email to guest
    if (email) {
      try {
        await sendCustomEmail({
          to: email,
          subject: `Meeting Request Received: ${date} (${start}–${end})`,
          html: buildGuestPendingEmailHtml({
            name,
            organization,
            date,
            start,
            end,
            meetingType: normalizedType,
            durationLabel,
            timezone: config.timezone,
            hostName: config.hostName,
            notes,
          }),
        })
      } catch (err) {
        console.warn('[MicrosoftMeetingService] Guest pending email notice:', err.message)
      }
    }
  }

  return {
    meeting: savedRequest,
    sharePoint: sharePointResult,
  }
}

/**
 * Step 2: Assistant (the assistant mailbox) Confirms (with Online Link or In-Person Location) or Declines.
 */
export async function respondToMeetingRequest({
  id,
  action, // 'accept' | 'decline'
  token = null,
  isAdmin = false, // caller has a verified admin session
  meetingLink = '',
  meetingLocation = '',
  declineReason = '',
}) {
  const config = getMeetingConfig()
  const existing = getMeetingById(id)

  if (!existing) {
    const err = new Error('Meeting request not found.')
    err.code = 'NOT_FOUND'
    throw err
  }

  // Either a signed-in admin, or the one-time action token from the approval email.
  if (!isAdmin && !isValidMeetingToken(existing, token)) {
    const err = new Error('Invalid or missing action token.')
    err.code = 'FORBIDDEN'
    throw err
  }

  const mType = existing.meetingType || 'in-person'

  if (action === 'accept') {
    if (existing.status === 'approved') {
      return { meeting: existing, alreadyProcessed: true }
    }

    if (mType === 'online' && !meetingLink.trim()) {
      const err = new Error(
        'Please enter the Online Meeting Link before confirming this online meeting.'
      )
      err.code = 'MISSING_DETAILS'
      throw err
    }

    if (mType === 'in-person' && !meetingLocation.trim()) {
      const err = new Error(
        'Please state the Meeting Place / Location before confirming this in-person meeting.'
      )
      err.code = 'MISSING_DETAILS'
      throw err
    }

    await verifyTimeRangeAvailable(existing.date, existing.start, existing.end, {
      excludeMeetingId: existing.id,
      allowImmediate: true,
    })

    let outlookResult = {
      eventId: null,
      webLink: null,
      teamsJoinUrl: meetingLink.trim() || null,
      synced: false,
      warning: null,
    }

    if (config.hasAzureCreds) {
      const ev = await createOutlookCalendarEvent({
        name: existing.name,
        email: existing.email,
        organization: existing.organization,
        notes: existing.notes,
        date: existing.date,
        start: existing.start,
        end: existing.end,
        meetingType: mType,
        meetingLink: meetingLink.trim(),
        meetingLocation: meetingLocation.trim(),
        config,
      })
      outlookResult = { ...ev, synced: true, warning: null }
    }

    if (config.hasAzureCreds && config.hasSharePointConfig) {
      try {
        const sp = await syncSharePointListItem({
          existingItemId: existing.sharePointItemId,
          statusLabel: 'Approved',
          name: existing.name,
          email: existing.email,
          organization: existing.organization,
          notes: existing.notes,
          date: existing.date,
          start: existing.start,
          end: existing.end,
          meetingType: mType,
          meetingLink: meetingLink.trim(),
          meetingLocation: meetingLocation.trim(),
        })
        existing.sharePointItemId = sp.itemId
      } catch (err) {
        console.warn('[MicrosoftMeetingService] SharePoint update warning:', err.message)
      }
    }

    const updated = updateMeeting(existing.id, {
      status: 'approved',
      meetingLink: meetingLink.trim(),
      meetingLocation: meetingLocation.trim(),
      outlookEventId: outlookResult.eventId,
      outlookWebLink: outlookResult.webLink,
      teamsJoinUrl: outlookResult.teamsJoinUrl,
      sharePointItemId: existing.sharePointItemId,
      approved_at: new Date().toISOString(),
    })

    const durationLabel =
      existing.durationLabel || formatDurationLabel(existing.start, existing.end)

    const approvalHtml = buildApprovedMeetingEmailHtml({
      name: existing.name,
      organization: existing.organization,
      date: existing.date,
      start: existing.start,
      end: existing.end,
      durationLabel,
      timezone: config.timezone,
      hostName: config.hostName,
      meetingType: mType,
      meetingLink: meetingLink.trim(),
      meetingLocation: meetingLocation.trim(),
      notes: existing.notes,
    })

    if (config.hasAzureCreds) {
      // 1. Send confirmation email to Guest
      if (existing.email) {
        try {
          await sendCustomEmail({
            to: existing.email,
            subject: `Meeting Confirmed: ${existing.date} (${existing.start}–${existing.end})`,
            html: approvalHtml,
          })
        } catch (err) {
          console.warn('[MicrosoftMeetingService] Guest confirmation email notice:', err.message)
        }
      }

      // 2. Send confirmation copy to Assistant (the assistant mailbox)
      if (config.assistantEmail) {
        try {
          await sendCustomEmail({
            to: config.assistantEmail,
            subject: `[Confirmed] Meeting with ${existing.name} — ${existing.date} (${existing.start}–${existing.end})`,
            html: approvalHtml,
          })
        } catch (err) {
          console.warn('[MicrosoftMeetingService] Assistant confirmation email notice:', err.message)
        }
      }
    }

    return { meeting: updated, outlook: outlookResult }
  }

  if (action === 'decline') {
    if (existing.status === 'declined') {
      return { meeting: existing, alreadyProcessed: true }
    }

    if (config.hasAzureCreds && config.hasSharePointConfig) {
      try {
        const sp = await syncSharePointListItem({
          existingItemId: existing.sharePointItemId,
          statusLabel: 'Declined',
          name: existing.name,
          email: existing.email,
          organization: existing.organization,
          notes: existing.notes,
          date: existing.date,
          start: existing.start,
          end: existing.end,
          meetingType: mType,
        })
        existing.sharePointItemId = sp.itemId
      } catch (err) {
        console.warn('[MicrosoftMeetingService] SharePoint decline update warning:', err.message)
      }
    }

    const updated = updateMeeting(existing.id, {
      status: 'declined',
      declineReason: declineReason || '',
      sharePointItemId: existing.sharePointItemId,
      declined_at: new Date().toISOString(),
    })

    if (config.hasAzureCreds && existing.email) {
      try {
        await sendCustomEmail({
          to: existing.email,
          subject: `Meeting Request Update: ${existing.date} (${existing.start}–${existing.end})`,
          html: buildGuestDeclinedEmailHtml({
            name: existing.name,
            date: existing.date,
            start: existing.start,
            end: existing.end,
            timezone: config.timezone,
            hostName: config.hostName,
            declineReason,
          }),
        })
      } catch (err) {
        console.warn('[MicrosoftMeetingService] Guest decline email notice:', err.message)
      }
    }

    return { meeting: updated }
  }

  throw new Error('Unsupported action. Use "accept" or "decline".')
}

/**
 * Assistant Direct Scheduling:
 * Allows the Assistant (the assistant mailbox) to schedule a meeting directly onto the host mailbox's
 * Outlook calendar (immediately Approved, no pending step).
 */
export async function scheduleMeetingDirectly({
  name,
  email,
  organization = '',
  notes = '',
  date,
  start,
  end,
  meetingType = 'in-person',
  meetingLink = '',
  meetingLocation = '',
}) {
  const config = getMeetingConfig()
  const normalizedType = meetingType === 'online' ? 'online' : 'in-person'

  if (normalizedType === 'online' && !meetingLink.trim()) {
    const err = new Error('Please provide the Online Meeting Link.')
    err.code = 'MISSING_DETAILS'
    throw err
  }

  if (normalizedType === 'in-person' && !meetingLocation.trim()) {
    const err = new Error('Please state the In-Person Meeting Place / Location.')
    err.code = 'MISSING_DETAILS'
    throw err
  }

  // Verify the time range doesn't conflict with an existing busy event on GM's calendar
  // (allowImmediate: true lets the Assistant schedule even on today/tomorrow if needed)
  await verifyTimeRangeAvailable(date, start, end, { allowImmediate: true })

  const durationLabel = formatDurationLabel(start, end)

  let outlookResult = {
    eventId: null,
    webLink: null,
    teamsJoinUrl: meetingLink.trim() || null,
    synced: false,
    warning: null,
  }

  if (config.hasAzureCreds) {
    const ev = await createOutlookCalendarEvent({
      name,
      email,
      organization,
      notes,
      date,
      start,
      end,
      meetingType: normalizedType,
      meetingLink: meetingLink.trim(),
      meetingLocation: meetingLocation.trim(),
      config,
    })
    outlookResult = { ...ev, synced: true, warning: null }
  }

  let sharePointResult = { saved: false, itemId: null, warning: null }
  if (config.hasAzureCreds && config.hasSharePointConfig) {
    try {
      const sp = await syncSharePointListItem({
        statusLabel: 'Approved',
        name,
        email,
        organization,
        notes,
        date,
        start,
        end,
        meetingType: normalizedType,
        meetingLink: meetingLink.trim(),
        meetingLocation: meetingLocation.trim(),
      })
      sharePointResult = { ...sp, warning: null }
    } catch (err) {
      console.warn('[MicrosoftMeetingService] SharePoint direct log warning:', err.message)
      sharePointResult.warning = err.message
    }
  }

  const savedMeeting = saveMeeting({
    name,
    email,
    organization,
    notes,
    date,
    start,
    end,
    meetingType: normalizedType,
    meetingLink: meetingLink.trim(),
    meetingLocation: meetingLocation.trim(),
    durationLabel,
    timezone: config.timezone,
    outlookEventId: outlookResult.eventId,
    outlookWebLink: outlookResult.webLink,
    teamsJoinUrl: outlookResult.teamsJoinUrl,
    sharePointItemId: sharePointResult.itemId,
    status: 'approved',
    approved_at: new Date().toISOString(),
  })

  const approvalHtml = buildApprovedMeetingEmailHtml({
    name,
    organization,
    date,
    start,
    end,
    durationLabel,
    timezone: config.timezone,
    hostName: config.hostName,
    meetingType: normalizedType,
    meetingLink: meetingLink.trim(),
    meetingLocation: meetingLocation.trim(),
    notes,
  })

  if (config.hasAzureCreds) {
    if (email) {
      try {
        await sendCustomEmail({
          to: email,
          subject: `Meeting Confirmed: ${date} (${start}–${end})`,
          html: approvalHtml,
        })
      } catch (err) {
        console.warn('[MicrosoftMeetingService] Direct guest email notice:', err.message)
      }
    }

    if (config.assistantEmail) {
      try {
        await sendCustomEmail({
          to: config.assistantEmail,
          subject: `[Scheduled] Meeting with ${name} — ${date} (${start}–${end})`,
          html: approvalHtml,
        })
      } catch (err) {
        console.warn('[MicrosoftMeetingService] Direct assistant email notice:', err.message)
      }
    }
  }

  return {
    meeting: savedMeeting,
    outlook: outlookResult,
    sharePoint: sharePointResult,
  }
}

/**
 * Daily 4:45 PM Next-Day Schedule Digest Email to the host mailbox
 * Fetches all Outlook Calendar events + approved meetings for Tomorrow (or targetDateStr)
 * and sends a structured daily schedule email to the host mailbox.
 */
export async function sendNextDayScheduleToGM(targetDateStr = null) {
  const config = getMeetingConfig()
  const { tomorrowStr } = getRelativeDatesInTimezone(config.timezone)
  const dateStr = targetDateStr || tomorrowStr

  const { events: outlookEvents } = await fetchOutlookEventsForDate(
    dateStr,
    config
  )

  const localApproved = getMeetings().filter(
    m =>
      m.date === dateStr &&
      (m.status === 'approved' || m.status === 'confirmed')
  )

  // Combine Outlook events and any local approved meetings not already represented by outlookEventId
  const combinedItems = []
  const seenEventIds = new Set()

  for (const m of localApproved) {
    if (m.outlookEventId) seenEventIds.add(m.outlookEventId)
    combinedItems.push({
      start: m.start,
      end: m.end,
      subject: `Meeting with ${m.name}${m.organization ? ` (${m.organization})` : ''}`,
      attendee: `${m.name} (${m.email})`,
      organization: m.organization || '—',
      mode: m.meetingType === 'online' ? 'Online' : 'In-Person',
      locationOrLink:
        m.meetingType === 'online'
          ? m.meetingLink || m.teamsJoinUrl || 'Online'
          : m.meetingLocation || 'In-Person',
      notes: m.notes || '',
    })
  }

  for (const ev of outlookEvents) {
    if (ev.id && seenEventIds.has(ev.id)) continue
    if (ev.showAs === 'free') continue

    const startTime = (ev.start?.dateTime || '').slice(11, 16) || 'All Day'
    const endTime = (ev.end?.dateTime || '').slice(11, 16) || ''
    const loc =
      ev.location?.displayName ||
      ev.onlineMeeting?.joinUrl ||
      'Outlook Calendar'

    combinedItems.push({
      start: startTime,
      end: endTime,
      subject: ev.subject || 'Busy / Scheduled Event',
      attendee:
        (ev.attendees || [])
          .map(a => a.emailAddress?.name || a.emailAddress?.address)
          .filter(Boolean)
          .join(', ') || '—',
      organization: '—',
      mode: ev.onlineMeeting?.joinUrl ? 'Online' : 'Calendar Event',
      locationOrLink: loc,
      notes: ev.bodyPreview || '',
    })
  }

  combinedItems.sort((a, b) => a.start.localeCompare(b.start))

  const html = buildNextDayScheduleDigestHtml({
    dateStr,
    timezone: config.timezone,
    hostName: config.hostName,
    items: combinedItems,
  })

  await sendCustomEmail({
    to: config.hostEmail,
    subject: `Tomorrow's Meeting Schedule — ${dateStr} (${combinedItems.length} ${
      combinedItems.length === 1 ? 'Meeting' : 'Meetings'
    })`,
    html,
  })

  return {
    sentTo: config.hostEmail,
    date: dateStr,
    meetingCount: combinedItems.length,
    items: combinedItems,
  }
}

// ─── Automatic In-Process 4:45 PM Daily Scheduler ─────────────────────────────
if (typeof globalThis !== 'undefined' && !globalThis.__gmDailyDigestSchedulerStarted) {
  globalThis.__gmDailyDigestSchedulerStarted = true
  globalThis.__lastSentDigestDate = null

  setInterval(async () => {
    try {
      const config = getMeetingConfig()
      if (!config.hasAzureCreds) return

      const nowInTz = new Date(
        new Date().toLocaleString('en-US', { timeZone: config.timezone })
      )
      const hours = nowInTz.getHours()
      const minutes = nowInTz.getMinutes()
      const todayKey = [
        nowInTz.getFullYear(),
        String(nowInTz.getMonth() + 1).padStart(2, '0'),
        String(nowInTz.getDate()).padStart(2, '0'),
      ].join('-')

      // Trigger at 16:45 (4:45 PM) once per day
      if (
        hours === 16 &&
        minutes === 45 &&
        globalThis.__lastSentDigestDate !== todayKey
      ) {
        globalThis.__lastSentDigestDate = todayKey
        console.log(
          `[DailyDigestScheduler] 4:45 PM reached (${todayKey}). Sending next-day schedule to ${config.hostEmail}...`
        )
        await sendNextDayScheduleToGM()
      }
    } catch (err) {
      console.error('[DailyDigestScheduler] Error:', err.message)
    }
  }, 30000)
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Email sent to Executive Assistant (the assistant mailbox) when someone requests a meeting
 */
function buildAssistantApprovalRequestEmailHtml({
  name,
  email,
  organization,
  notes,
  date,
  start,
  end,
  meetingType,
  durationLabel,
  timezone,
  hostName,
  reviewUrl,
  declineUrl,
}) {
  const isOnline = meetingType === 'online'
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>New Meeting Request</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:36px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#18181b;padding:28px 36px;text-align:center;">
            <div style="font-size:12px;color:#f472b6;letter-spacing:3px;text-transform:uppercase;font-weight:700;">Executive Assistant Action Required</div>
            <div style="font-size:22px;font-weight:700;color:#ffffff;margin-top:6px;">New ${isOnline ? 'Online' : 'In-Person'} Meeting Request</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 36px 0;">
            <p style="color:#3f3f46;font-size:15px;line-height:1.7;margin:0;">
              <strong>${escapeHtml(name)}</strong>${organization ? ` from <strong>${escapeHtml(organization)}</strong>` : ''} has requested an <strong>${isOnline ? 'Online' : 'In-Person'}</strong> meeting with <strong>${escapeHtml(hostName)}</strong>.
              <br/><br/>
              To confirm this request, please open the confirmation portal below to ${
                isOnline
                  ? '<strong>paste the Online Meeting Link</strong>'
                  : '<strong>state the In-Person Meeting Place / Location</strong>'
              } and approve.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 36px 0;">
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border-radius:10px;border-left:4px solid #db2777;">
              <tr>
                <td style="padding:12px 20px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Requested Date &amp; Time</div>
                  <div style="font-size:16px;font-weight:700;color:#18181b;margin-top:4px;">${escapeHtml(date)} &bull; ${escapeHtml(start)} &ndash; ${escapeHtml(end)} (${escapeHtml(durationLabel)}, ${escapeHtml(timezone)})</div>
                </td>
              </tr>
              <tr>
                <td style="padding:12px 20px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Meeting Format</div>
                  <div style="font-size:15px;font-weight:700;color:#18181b;margin-top:4px;">${isOnline ? 'Online Meeting (Requires Meeting Link)' : 'In-Person Meeting (Requires Location / Place)'}</div>
                </td>
              </tr>
              <tr>
                <td style="padding:12px 20px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Requester</div>
                  <div style="font-size:15px;font-weight:700;color:#18181b;margin-top:4px;">${escapeHtml(name)} (${escapeHtml(email)})</div>
                </td>
              </tr>
              <tr>
                <td style="padding:12px 20px;${notes ? 'border-bottom:1px solid #e5e7eb;' : ''}">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Organization</div>
                  <div style="font-size:15px;color:#18181b;margin-top:4px;">${escapeHtml(organization || 'Not specified')}</div>
                </td>
              </tr>
              ${
                notes
                  ? `<tr>
                      <td style="padding:12px 20px;">
                        <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Topic / Notes</div>
                        <div style="font-size:14px;color:#3f3f46;margin-top:4px;">${escapeHtml(notes)}</div>
                      </td>
                    </tr>`
                  : ''
              }
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 36px;text-align:center;">
            <a href="${escapeHtml(reviewUrl)}" style="display:inline-block;background:#16a34a;color:#ffffff;padding:13px 28px;border-radius:999px;font-weight:700;font-size:14px;text-decoration:none;margin:0 8px 10px;">
              &#10003; Review, Add ${isOnline ? 'Link' : 'Location'} &amp; Confirm
            </a>
            <a href="${escapeHtml(declineUrl)}" style="display:inline-block;background:#dc2626;color:#ffffff;padding:13px 28px;border-radius:999px;font-weight:700;font-size:14px;text-decoration:none;margin:0 8px 10px;">
              &#10005; Decline Request
            </a>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

/**
 * Email sent to guest when request is submitted (pending approval)
 */
function buildGuestPendingEmailHtml({
  name,
  organization,
  date,
  start,
  end,
  meetingType,
  durationLabel,
  timezone,
  hostName,
  notes,
}) {
  const isOnline = meetingType === 'online'
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Meeting Request Submitted</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:36px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#18181b;padding:28px 36px;text-align:center;">
            <div style="font-size:12px;color:#f472b6;letter-spacing:3px;text-transform:uppercase;font-weight:700;">Pending Confirmation</div>
            <div style="font-size:22px;font-weight:700;color:#ffffff;margin-top:6px;">Meeting Request Received</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 36px 0;">
            <p style="color:#3f3f46;font-size:15px;line-height:1.7;margin:0;">
              Hello <strong>${escapeHtml(name)}</strong>,<br/><br/>
              Your request for an <strong>${isOnline ? 'Online' : 'In-Person'}</strong> meeting with <strong>${escapeHtml(hostName)}</strong> has been received and is awaiting confirmation. Once approved, you will receive a confirmation email with the ${
                isOnline ? 'online meeting link' : 'meeting location'
              }.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 36px 32px;">
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border-radius:10px;border-left:4px solid #db2777;">
              <tr>
                <td style="padding:12px 20px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Requested Date &amp; Time</div>
                  <div style="font-size:16px;font-weight:700;color:#18181b;margin-top:4px;">${escapeHtml(date)} &bull; ${escapeHtml(start)} &ndash; ${escapeHtml(end)} (${escapeHtml(durationLabel)}, ${escapeHtml(timezone)})</div>
                </td>
              </tr>
              <tr>
                <td style="padding:12px 20px;${organization || notes ? 'border-bottom:1px solid #e5e7eb;' : ''}">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Format</div>
                  <div style="font-size:15px;font-weight:700;color:#18181b;margin-top:4px;">${isOnline ? 'Online Meeting' : 'In-Person Meeting'}</div>
                </td>
              </tr>
              ${
                organization
                  ? `<tr>
                      <td style="padding:12px 20px;${notes ? 'border-bottom:1px solid #e5e7eb;' : ''}">
                        <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Organization</div>
                        <div style="font-size:15px;color:#18181b;margin-top:4px;">${escapeHtml(organization)}</div>
                      </td>
                    </tr>`
                  : ''
              }
              ${
                notes
                  ? `<tr>
                      <td style="padding:12px 20px;">
                        <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Topic / Notes</div>
                        <div style="font-size:14px;color:#3f3f46;margin-top:4px;">${escapeHtml(notes)}</div>
                      </td>
                    </tr>`
                  : ''
              }
            </table>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

/**
 * Confirmation email sent to Guest and Assistant (the assistant mailbox) when meeting is Approved or Directly Scheduled
 */
function buildApprovedMeetingEmailHtml({
  name,
  organization,
  date,
  start,
  end,
  durationLabel,
  timezone,
  hostName,
  meetingType,
  meetingLink,
  meetingLocation,
  notes,
}) {
  const isOnline = meetingType === 'online'
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Meeting Confirmed</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:36px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#18181b;padding:28px 36px;text-align:center;">
            <span style="display:inline-block;background:#dcfce7;color:#15803d;padding:6px 18px;border-radius:999px;font-weight:700;font-size:11px;letter-spacing:1px;text-transform:uppercase;">&#10003; Approved &amp; Scheduled</span>
            <div style="font-size:22px;font-weight:700;color:#ffffff;margin-top:10px;">Meeting Confirmed</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 36px 0;">
            <p style="color:#3f3f46;font-size:15px;line-height:1.7;margin:0;">
              Hello <strong>${escapeHtml(name)}</strong>,<br/><br/>
              Your <strong>${isOnline ? 'Online' : 'In-Person'}</strong> meeting with <strong>${escapeHtml(hostName)}</strong> has been confirmed and scheduled. Please find the details below.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 36px 0;">
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border-radius:10px;border-left:4px solid #16a34a;">
              <tr>
                <td style="padding:12px 20px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Date &amp; Time</div>
                  <div style="font-size:16px;font-weight:700;color:#18181b;margin-top:4px;">${escapeHtml(date)} &bull; ${escapeHtml(start)} &ndash; ${escapeHtml(end)} (${escapeHtml(durationLabel)}, ${escapeHtml(timezone)})</div>
                </td>
              </tr>
              <tr>
                <td style="padding:12px 20px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">${isOnline ? 'Online Meeting Link' : 'Meeting Location / Place'}</div>
                  <div style="font-size:15px;font-weight:700;color:#18181b;margin-top:4px;">
                    ${
                      isOnline
                        ? `<a href="${escapeHtml(meetingLink)}" style="color:#0f766e;text-decoration:underline;">${escapeHtml(meetingLink)}</a>`
                        : escapeHtml(meetingLocation)
                    }
                  </div>
                </td>
              </tr>
              ${
                organization
                  ? `<tr>
                      <td style="padding:12px 20px;${notes ? 'border-bottom:1px solid #e5e7eb;' : ''}">
                        <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Organization</div>
                        <div style="font-size:15px;color:#18181b;margin-top:4px;">${escapeHtml(organization)}</div>
                      </td>
                    </tr>`
                  : ''
              }
              ${
                notes
                  ? `<tr>
                      <td style="padding:12px 20px;">
                        <div style="font-size:11px;color:#6b7280;text-transform:uppercase;">Topic / Notes</div>
                        <div style="font-size:14px;color:#3f3f46;margin-top:4px;">${escapeHtml(notes)}</div>
                      </td>
                    </tr>`
                  : ''
              }
            </table>
          </td>
        </tr>
        ${
          isOnline && meetingLink
            ? `<tr>
                <td style="padding:24px 36px;text-align:center;">
                  <a href="${escapeHtml(meetingLink)}" style="display:inline-block;background:#0f766e;color:#ffffff;padding:13px 28px;border-radius:999px;font-weight:700;font-size:14px;text-decoration:none;">
                    Join Online Meeting
                  </a>
                </td>
              </tr>`
            : '<tr><td style="padding:20px;"></td></tr>'
        }
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

/**
 * Email sent to guest when meeting is Declined
 */
function buildGuestDeclinedEmailHtml({
  name,
  date,
  start,
  end,
  timezone,
  hostName,
  declineReason,
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Meeting Request Update</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:36px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#18181b;padding:28px 36px;text-align:center;">
            <span style="display:inline-block;background:#fee2e2;color:#dc2626;padding:6px 18px;border-radius:999px;font-weight:700;font-size:11px;letter-spacing:1px;text-transform:uppercase;">Unable to Accommodate</span>
            <div style="font-size:22px;font-weight:700;color:#ffffff;margin-top:10px;">Meeting Request Update</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 36px 24px;">
            <p style="color:#3f3f46;font-size:15px;line-height:1.7;margin:0;">
              Hello <strong>${escapeHtml(name)}</strong>,<br/><br/>
              Thank you for reaching out. Unfortunately, <strong>${escapeHtml(hostName)}</strong> is unable to accommodate the requested meeting on <strong>${escapeHtml(date)} (${escapeHtml(start)} &ndash; ${escapeHtml(end)}, ${escapeHtml(timezone)})</strong>.
            </p>
            ${
              declineReason
                ? `<div style="margin-top:18px;background:#fdf2f8;border:1px solid #fbcfe8;border-radius:8px;padding:14px 18px;color:#3f3f46;font-size:14px;">
                    <strong>Note:</strong> ${escapeHtml(declineReason)}
                  </div>`
                : ''
            }
            <p style="color:#6b7280;font-size:14px;line-height:1.7;margin:18px 0 0;">
              You are welcome to propose another date or time through the booking link.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

/**
 * Daily 4:45 PM Next-Day Schedule Digest HTML sent to the host mailbox
 */
function buildNextDayScheduleDigestHtml({ dateStr, timezone, hostName, items }) {
  const rowsHtml =
    items.length === 0
      ? `<tr>
          <td colspan="4" style="padding:24px;text-align:center;color:#6b7280;font-size:14px;">
            No meetings scheduled for tomorrow (${escapeHtml(dateStr)}).
          </td>
        </tr>`
      : items
          .map(
            item => `
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-weight:700;color:#18181b;white-space:nowrap;font-size:13.5px;">
                ${escapeHtml(item.start)}${item.end ? ` – ${escapeHtml(item.end)}` : ''}
              </td>
              <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:13.5px;color:#18181b;">
                <div style="font-weight:700;">${escapeHtml(item.subject)}</div>
                ${
                  item.attendee && item.attendee !== '—'
                    ? `<div style="font-size:12px;color:#6b7280;margin-top:2px;">${escapeHtml(item.attendee)}</div>`
                    : ''
                }
                ${
                  item.notes
                    ? `<div style="font-size:12px;color:#3f3f46;margin-top:4px;"><em>${escapeHtml(item.notes)}</em></div>`
                    : ''
                }
              </td>
              <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#18181b;">
                <span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background:${
                  item.mode === 'Online' ? '#ccfbf1' : '#ede9fe'
                };color:${item.mode === 'Online' ? '#0f766e' : '#6d28d9'};">
                  ${escapeHtml(item.mode)}
                </span>
              </td>
              <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#3f3f46;">
                ${
                  String(item.locationOrLink || '').startsWith('http')
                    ? `<a href="${escapeHtml(item.locationOrLink)}" style="color:#0f766e;font-weight:600;">Join Link</a>`
                    : escapeHtml(item.locationOrLink)
                }
              </td>
            </tr>`
          )
          .join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Next-Day Schedule — ${escapeHtml(dateStr)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:36px 16px;">
    <tr><td align="center">
      <table width="680" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#18181b;padding:28px 36px;text-align:center;">
            <div style="font-size:11px;color:#f472b6;letter-spacing:3px;text-transform:uppercase;font-weight:700;">Daily 4:45 PM Schedule Digest</div>
            <div style="font-size:22px;font-weight:700;color:#ffffff;margin-top:6px;">Tomorrow's Schedule (${escapeHtml(dateStr)})</div>
            <div style="font-size:13px;color:#9ca3af;margin-top:4px;">${escapeHtml(hostName)} &bull; ${escapeHtml(timezone)}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 32px;">
            <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;border-collapse:collapse;">
              <thead>
                <tr style="background:#fafafa;">
                  <th style="padding:12px 16px;text-align:left;font-size:11px;text-transform:uppercase;color:#6b7280;border-bottom:1px solid #e5e7eb;">Time</th>
                  <th style="padding:12px 16px;text-align:left;font-size:11px;text-transform:uppercase;color:#6b7280;border-bottom:1px solid #e5e7eb;">Meeting / Attendee</th>
                  <th style="padding:12px 16px;text-align:left;font-size:11px;text-transform:uppercase;color:#6b7280;border-bottom:1px solid #e5e7eb;">Format</th>
                  <th style="padding:12px 16px;text-align:left;font-size:11px;text-transform:uppercase;color:#6b7280;border-bottom:1px solid #e5e7eb;">Location / Link</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}
