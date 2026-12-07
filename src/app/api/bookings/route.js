import { NextResponse } from 'next/server'
import { getBookings, saveBooking, updateBookingStatus, bookingCustomerName } from '@/lib/db'
import { sendAcceptanceEmail, sendRejectionEmail } from '@/lib/emailService'

export async function GET() {
  const bookings = getBookings()
  return NextResponse.json(bookings)
}

export async function POST(request) {
  const body = await request.json()

  // Robust validation to prevent overlaps
  const bookings = getBookings()
  const overlapping = bookings.some(b =>
    b.status === 'accepted' &&
    b.room === body.room &&
    b.date === body.date &&
    body.start < b.end && body.end > b.start
  )

  if (overlapping) {
    return NextResponse.json({ error: 'Time slot already booked' }, { status: 400 })
  }

  const newBooking = saveBooking(body)
  return NextResponse.json(newBooking)
}

/**
 * PATCH /api/bookings
 * Legacy endpoint kept for backward compatibility.
 * For full email notifications, use the dedicated /accept and /reject routes.
 */
export async function PATCH(request) {
  const body = await request.json()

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

