/**
 * POST /api/bookings/send-custom   (admin only)
 * --------------------------------------------
 * Sends a custom HTML email to the person who made an existing booking.
 * Body: { id: string, subject: string, html: string, to?: string }
 *
 * The recipient is always the email stored on booking `id`. An optional `to` is
 * accepted only if it matches that address, so this endpoint can never be used as
 * an open mail relay. In DEMO_MODE nothing is sent: the message is captured in
 * the demo outbox (see /demo).
 */

import { NextResponse } from 'next/server'
import { requireAdmin, isDemoMode } from '@/lib/auth'
import { getBookings } from '@/lib/db'
import { sendCustomEmail } from '@/lib/emailService'

export async function POST(request) {
  // Admin only (also enforced by src/proxy.js).
  const denied = requireAdmin(request)
  if (denied) return denied

  try {
    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const { id, to, subject, html } = body || {}

    if (!id || !subject || !html) {
      return NextResponse.json(
        { error: 'Missing required fields: id, subject, html' },
        { status: 400 }
      )
    }

    const booking = getBookings().find(b => b.id === id)
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    }
    if (!booking.email) {
      return NextResponse.json({ error: 'Booking has no email address' }, { status: 400 })
    }
    if (to && String(to).trim().toLowerCase() !== String(booking.email).trim().toLowerCase()) {
      return NextResponse.json(
        { error: 'Recipient must be the email address on the booking.' },
        { status: 400 }
      )
    }

    // In demo mode sendCustomEmail() only records the message in the outbox.
    const result = await sendCustomEmail({
      to: booking.email,
      subject: String(subject).slice(0, 200),
      html: String(html),
    })

    return NextResponse.json({
      success: true,
      demo: isDemoMode(),
      messageId: result?.messageId || null,
      message: isDemoMode()
        ? 'Demo mode: email captured in the demo outbox (not sent).'
        : 'Custom email sent to the booking contact.',
    })
  } catch (err) {
    console.error('[/api/bookings/send-custom] Error:', err.message)
    return NextResponse.json({ error: 'Failed to send email' }, { status: 500 })
  }
}
