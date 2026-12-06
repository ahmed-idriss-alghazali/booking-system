/**
 * POST /api/bookings/send-custom
 * --------------------------------
 * Sends a fully custom HTML email via Nodemailer.
 * Body: { to: string, subject: string, html: string }
 */

import { NextResponse } from 'next/server'
import { sendCustomEmail } from '@/lib/emailService'

export async function POST(request) {
  try {
    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const { to, subject, html } = body

    if (!to || !subject || !html) {
      return NextResponse.json(
        { error: 'Missing required fields: to, subject, html' },
        { status: 400 }
      )
    }

    const result = await sendCustomEmail({ to, subject, html })

    return NextResponse.json({
      success: true,
      messageId: result.messageId,
      message: `Custom email sent to ${to} successfully.`,
    })
  } catch (err) {
    console.error('[/api/bookings/send-custom] Error:', err.message)
    return NextResponse.json({ error: err.message || 'Failed to send email' }, { status: 500 })
  }
}
