/**
 * POST /api/bookings/reject
 * -------------------------
 * Rejects a pending booking request and sends a rejection email with reason.
 * Body: { id: string, rejectionReason: string }
 */

import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { getBookings, updateBookingStatus, bookingCustomerName } from '@/lib/db'
import { sendRejectionEmail } from '@/lib/emailService'

export async function POST(request) {
  // Admin only (also enforced by src/proxy.js).
  const denied = requireAdmin(request)
  if (denied) return denied

  try {
    // ── 1. Parse & Validate ────────────────────────────────────────────────
    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const { id, rejectionReason } = body

    if (!id) {
      return NextResponse.json({ error: 'Missing required field: id' }, { status: 400 })
    }
    if (!rejectionReason || rejectionReason.trim().length === 0) {
      return NextResponse.json({ error: 'Missing required field: rejectionReason' }, { status: 400 })
    }

    // ── 2. Find Booking ────────────────────────────────────────────────────
    const bookings = getBookings()
    const target = bookings.find(b => b.id === id)

    if (!target) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    }

    if (target.status !== 'pending') {
      return NextResponse.json(
        { error: `Booking is already ${target.status}` },
        { status: 409 }
      )
    }

    // ── 3. Update Status in DB ─────────────────────────────────────────────
    let emailSent = false
    let emailError = null

    const updated = updateBookingStatus(id, 'rejected', {
      rejectionReason: rejectionReason.trim(),
      emailSent: false,
      emailSentAt: null,
      emailError: null,
    })

    // ── 4. Send Rejection Email ────────────────────────────────────────────
    try {
      await sendRejectionEmail({
        to: updated.email,
        customerName: bookingCustomerName(updated),
        room: updated.room,
        date: updated.date,
        start: updated.start,
        end: updated.end,
        rejectionReason: rejectionReason.trim(),
      })

      emailSent = true

      // Persist email success metadata
      updateBookingStatus(id, 'rejected', {
        rejectionReason: rejectionReason.trim(),
        emailSent: true,
        emailSentAt: new Date().toISOString(),
        emailError: null,
      })
    } catch (emailErr) {
      emailError = emailErr.message
      console.error('[/api/bookings/reject] Email failed:', emailErr.message)

      // Persist email failure metadata (don't fail the whole request)
      updateBookingStatus(id, 'rejected', {
        rejectionReason: rejectionReason.trim(),
        emailSent: false,
        emailSentAt: null,
        emailError: emailErr.message,
      })
    }

    // ── 5. Respond ─────────────────────────────────────────────────────────
    return NextResponse.json({
      success: true,
      booking: updated,
      emailSent,
      emailError,
      message: emailSent
        ? 'Request rejected and notification email sent successfully.'
        : 'Request rejected. Email could not be sent — check server logs.',
    })
  } catch (err) {
    console.error('[/api/bookings/reject] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
