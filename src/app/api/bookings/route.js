import { NextResponse } from 'next/server'
import { getBookings, saveBooking, updateBookingStatus, bookingCustomerName } from '@/lib/db'
import { sendAcceptanceEmail, sendRejectionEmail } from '@/lib/emailService'
import { isAdminRequest, requireAdmin } from '@/lib/auth'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * GET /api/bookings
 *  - Admin: every booking with full details.
 *  - Public: only the busy time ranges of accepted bookings (no names, emails,
 *    phones or purposes of other people).
 */
export async function GET(request) {
  const bookings = getBookings()
  if (isAdminRequest(request)) {
    return NextResponse.json(bookings)
  }
  const publicView = bookings
    .filter(b => b.status === 'accepted')
    .map(b => ({ room: b.room, date: b.date, start: b.start, end: b.end, status: b.status }))
  return NextResponse.json(publicView)
}

/** POST /api/bookings — public booking request (always created as "pending"). */
export async function POST(request) {
  let body
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const str = v => (typeof v === 'string' ? v.trim() : '')
  const booking = {
    customer: str(body.customer || body.name).slice(0, 120),
    email: str(body.email).slice(0, 200),
    phone: str(body.phone).slice(0, 40),
    purpose: str(body.purpose).slice(0, 500),
    attendees: Number.parseInt(body.attendees, 10) || 0,
    room: str(body.room).slice(0, 120),
    date: str(body.date),
    start: str(body.start),
    end: str(body.end),
  }

  if (!booking.customer || !booking.room) {
    return NextResponse.json({ error: 'Name and room are required.' }, { status: 400 })
  }
  if (!EMAIL_RE.test(booking.email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })
  }
  if (
    !DATE_RE.test(booking.date) ||
    !TIME_RE.test(booking.start) ||
    !TIME_RE.test(booking.end) ||
    booking.start >= booking.end
  ) {
    return NextResponse.json({ error: 'Please select a valid date and time range.' }, { status: 400 })
  }

  // Robust validation to prevent overlaps
  const bookings = getBookings()
  const overlapping = bookings.some(b =>
    b.status === 'accepted' &&
    b.room === booking.room &&
    b.date === booking.date &&
    booking.start < b.end && booking.end > b.start
  )

  if (overlapping) {
    return NextResponse.json({ error: 'Time slot already booked' }, { status: 400 })
  }

  const newBooking = saveBooking(booking)
  return NextResponse.json(newBooking)
}

/**
 * PATCH /api/bookings  (admin only)
 * Legacy endpoint kept for backward compatibility.
 * For full email notifications, use the dedicated /accept and /reject routes.
 */
export async function PATCH(request) {
  const denied = requireAdmin(request)
  if (denied) return denied

  let body
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!['accepted', 'rejected', 'pending'].includes(body.status)) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
  }

  // Prevent admin from double-booking if they try to accept conflicting requests
  if (body.status === 'accepted') {
    const bookings = getBookings()
    const targetBooking = bookings.find(b => b.id === body.id)

    if (targetBooking) {
      const overlapping = bookings.some(b =>
        b.id !== body.id &&
        b.status === 'accepted' &&
        b.room === targetBooking.room &&
        b.date === targetBooking.date &&
        targetBooking.start < b.end && targetBooking.end > b.start
      )

      if (overlapping) {
        return NextResponse.json({ error: 'Conflict: This room is already booked by another accepted request during this time.' }, { status: 400 })
      }
    }
  }

  const updated = updateBookingStatus(body.id, body.status)

  // Send appropriate email based on the new status
  if (updated) {
    try {
      if (updated.status === 'accepted') {
        await sendAcceptanceEmail({
          to: updated.email,
          customerName: bookingCustomerName(updated),
          room: updated.room,
          date: updated.date,
          start: updated.start,
          end: updated.end,
          purpose: updated.purpose,
        })
        console.log('[PATCH /api/bookings] Acceptance email sent to', updated.email)
      } else if (updated.status === 'rejected') {
        await sendRejectionEmail({
          to: updated.email,
          customerName: bookingCustomerName(updated),
          room: updated.room,
          date: updated.date,
          start: updated.start,
          end: updated.end,
          rejectionReason: body.rejectionReason || 'Your request could not be accommodated at this time.',
        })
        console.log('[PATCH /api/bookings] Rejection email sent to', updated.email)
      }
    } catch (err) {
      console.error('[PATCH /api/bookings] Email error:', err.message)
    }
  }

  return NextResponse.json(updated)
}
