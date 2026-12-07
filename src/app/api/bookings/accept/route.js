/**
 * POST /api/bookings/accept
 * -------------------------
 * Accepts a pending booking request and sends a confirmation email.
 * Body: { id: string }
 */

import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { getBookings, updateBookingStatus, bookingCustomerName } from '@/lib/db'
import { sendAcceptanceEmail } from '@/lib/emailService'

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

    const { id } = body
    if (!id) {
      return NextResponse.json({ error: 'Missing required field: id' }, { status: 400 })
    }

    // ── 2. Conflict Check (prevent double-booking) ─────────────────────────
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

    const conflict = bookings.some(b =>
      b.id !== id &&
      b.status === 'accepted' &&
      b.room === target.room &&
      b.date === target.date &&
      target.start < b.end &&
      target.end > b.start
    )

    if (conflict) {
      return NextResponse.json(
        { error: 'Conflict: This room is already booked by another accepted request during this time.' },
        { status: 400 }
      )
    }

    // ── 3. Update Status in DB ─────────────────────────────────────────────
    let emailSent = false
    let emailError = null

    const updated = updateBookingStatus(id, 'accepted', {
      emailSent: false,
      emailSentAt: null,
      emailError: null,
    })

    // ── 4. Send Acceptance Email ───────────────────────────────────────────
    try {
      await sendAcceptanceEmail({
        to: updated.email,
        customerName: bookingCustomerName(updated),
        room: updated.room,
        date: updated.date,
        start: updated.start,
        end: updated.end,
        purpose: updated.purpose,
      })

      emailSent = true

      // Persist email success metadata
      updateBookingStatus(id, 'accepted', {
        emailSent: true,
        emailSentAt: new Date().toISOString(),
        emailError: null,
      })
    } catch (emailErr) {
      emailError = emailErr.message
      console.error('[/api/bookings/accept] Email failed:', emailErr.message)

      // Persist email failure metadata (don't fail the whole request)
      updateBookingStatus(id, 'accepted', {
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
        ? 'Request approved and confirmation email sent successfully.'
        : 'Request approved. Email could not be sent — check server logs.',
    })
  } catch (err) {
    console.error('[/api/bookings/accept] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
