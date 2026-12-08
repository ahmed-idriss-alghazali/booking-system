/**
 * emailService.js
 * ---------------
 * Email service using Microsoft Graph API with OAuth2 Client Credentials.
 * Bypasses SMTP entirely — works even when Security Defaults / MFA are enabled.
 *
 * Required env vars:
 *   AZURE_TENANT_ID     – Directory (tenant) ID from Azure AD
 *   AZURE_CLIENT_ID     – Application (client) ID from Azure AD
 *   AZURE_CLIENT_SECRET – Client secret value from Azure AD
 *   MS365_EMAIL         – The sender email address (e.g. info@example.com)
 */

import { BRAND } from '@/lib/branding'
import { addOutboxEmail } from '@/lib/db'

const DEMO_MODE = process.env.DEMO_MODE === 'true'

// ─── Token Cache ──────────────────────────────────────────────────────────────

let cachedToken = null
let tokenExpiresAt = 0

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Get an OAuth2 access token using client credentials grant flow.
 * Tokens are cached in memory until they expire.
 */
async function getAccessToken() {
  const tenantId = process.env.AZURE_TENANT_ID
  const clientId = process.env.AZURE_CLIENT_ID
  const clientSecret = process.env.AZURE_CLIENT_SECRET

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      '[EmailService] Missing Azure AD credentials. Set AZURE_TENANT_ID, AZURE_CLIENT_ID, and AZURE_CLIENT_SECRET in .env.local'
    )
  }

  // Return cached token if still valid (with 60s buffer)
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
    const errorData = await response.text()
    throw new Error(`[EmailService] Failed to get access token: ${response.status} — ${errorData}`)
  }

  const data = await response.json()
  cachedToken = data.access_token
  tokenExpiresAt = Date.now() + data.expires_in * 1000

  console.log('[EmailService] ✅ OAuth2 access token acquired')
  return cachedToken
}

// ─── Core Send Function ───────────────────────────────────────────────────────

/**
 * Send an email via Microsoft Graph API.
 * @param {Object} opts
 * @param {string} opts.to      – Recipient email
 * @param {string} opts.subject – Email subject
 * @param {string} opts.html    – HTML body
 */
async function sendViaGraph({ to, subject, html, kind = 'email', meta = {} }) {
  // Demo mode: never contact Microsoft; capture the message in the outbox.
  if (DEMO_MODE) {
    addOutboxEmail({ to, subject, html, kind, meta })
    console.log(`[EmailService] 🧪 DEMO: captured email to ${to} — "${subject}"`)
    return { success: true, demo: true }
  }

  const senderEmail = process.env.MS365_EMAIL || process.env.OUTLOOK_USER

  if (!senderEmail) {
    throw new Error('[EmailService] Missing MS365_EMAIL in .env.local')
  }

  const accessToken = await getAccessToken()

  const graphUrl = `https://graph.microsoft.com/v1.0/users/${senderEmail}/sendMail`

  const emailPayload = {
    message: {
      subject,
      body: {
        contentType: 'HTML',
        content: html,
      },
      toRecipients: [
        {
          emailAddress: { address: to },
        },
      ],
    },
    saveToSentItems: true,
  }

  const response = await fetch(graphUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(emailPayload),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`[EmailService] Graph API error ${response.status}: ${errorText}`)
  }

  // Graph API returns 202 Accepted with no body on success
  console.log(`[EmailService] ✅ Email sent to ${to} via Microsoft Graph API`)
  return { success: true }
}

// ─── Public Functions ─────────────────────────────────────────────────────────

/**
 * Send a booking acceptance/approval email.
 */
export async function sendAcceptanceEmail({ to, customerName, room, date, start, end, purpose }) {
  try {
    const result = await sendViaGraph({
      to,
      subject: `Event Request Approved — ${BRAND.name} ✅`,
      html: buildAcceptanceHtml({ customerName, room, date, start, end, purpose }),
      kind: 'booking-accepted',
    })
    console.log('[EmailService] ✅ Acceptance email sent to', to)
    return result
  } catch (error) {
    console.error('[EmailService] ❌ Failed to send acceptance email:', error.message)
    throw error
  }
}

/**
 * Send a booking rejection email with reason.
 */
export async function sendRejectionEmail({ to, customerName, room, date, start, end, rejectionReason }) {
  try {
    const result = await sendViaGraph({
      to,
      subject: `Event Request Update — ${BRAND.name}`,
      html: buildRejectionHtml({ customerName, room, date, start, end, rejectionReason }),
      kind: 'booking-rejected',
    })
    console.log('[EmailService] ✅ Rejection email sent to', to)
    return result
  } catch (error) {
    console.error('[EmailService] ❌ Failed to send rejection email:', error.message)
    throw error
  }
}

/**
 * Send a fully custom HTML email.
 */
export async function sendCustomEmail({ to, subject, html }) {
  if (!to || !subject || !html) {
    throw new Error('[EmailService] sendCustomEmail requires: to, subject, html')
  }

  try {
    const result = await sendViaGraph({ to, subject, html, kind: 'custom' })
    console.log('[EmailService] ✅ Custom email sent to', to)
    return result
  } catch (error) {
    console.error('[EmailService] ❌ Failed to send custom email:', error.message)
    throw error
  }
}

// ─── HTML Template Builders ───────────────────────────────────────────────────

/** Builds the acceptance email HTML string */
function buildAcceptanceHtml({ customerName, room, date, start, end, purpose }) {
  const safeName = escapeHtml(customerName)
  const safeRoom = escapeHtml(room)
  const safeDate = escapeHtml(date)
  const safeStart = escapeHtml(start)
  const safeEnd = escapeHtml(end)
  const safePurpose = escapeHtml(purpose)
  const brandName = escapeHtml(BRAND.name)
  const shortName = escapeHtml(BRAND.shortName)
  const contactEmail = escapeHtml(BRAND.contactEmail)
  const website = escapeHtml(BRAND.website)

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Event Request Approved</title>
</head>
<body style="margin:0;padding:0;background:#f0f2f5;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.09);">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#18181b 0%,#3f3f46 100%);padding:36px 40px;text-align:center;">
            <div style="font-size:30px;font-weight:900;color:#f472b6;letter-spacing:3px;">${shortName}</div>
            <div style="font-size:11px;color:rgba(255,255,255,0.55);letter-spacing:4px;text-transform:uppercase;margin-top:4px;">${brandName}</div>
          </td>
        </tr>

        <!-- Badge -->
        <tr>
          <td style="padding:32px 40px 0;text-align:center;">
            <span style="display:inline-block;background:#dcfce7;color:#15803d;padding:10px 28px;border-radius:999px;font-weight:700;font-size:13px;letter-spacing:1px;">&#10003; &nbsp;REQUEST APPROVED</span>
          </td>
        </tr>

        <!-- Greeting -->
        <tr>
          <td style="padding:28px 40px 0;">
            <h2 style="color:#18181b;font-size:21px;margin:0 0 14px 0;">Dear ${safeName},</h2>
            <p style="color:#52525b;font-size:15px;line-height:1.75;margin:0;">
              We are pleased to inform you that your event booking request has been <strong style="color:#15803d;">officially approved</strong> by ${brandName} management. Your event details are confirmed below.
            </p>
          </td>
        </tr>

        <!-- Booking Details Card -->
        <tr>
          <td style="padding:24px 40px 0;">
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border-radius:10px;border-left:5px solid #db2777;overflow:hidden;">
              <tr>
                <td style="padding:16px 24px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Room / Venue</div>
                  <div style="font-size:17px;font-weight:700;color:#18181b;margin-top:5px;">${safeRoom}</div>
                </td>
              </tr>
              <tr>
                <td style="padding:16px 24px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Date</div>
                  <div style="font-size:17px;font-weight:700;color:#18181b;margin-top:5px;">${safeDate}</div>
                </td>
              </tr>
              <tr>
                <td style="padding:16px 24px;${safePurpose ? 'border-bottom:1px solid #e5e7eb;' : ''}">
                  <div style="font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Time</div>
                  <div style="font-size:17px;font-weight:700;color:#18181b;margin-top:5px;">${safeStart} &ndash; ${safeEnd}</div>
                </td>
              </tr>
              ${safePurpose ? `<tr>
                <td style="padding:16px 24px;">
                  <div style="font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Purpose</div>
                  <div style="font-size:15px;color:#3f3f46;margin-top:5px;">${safePurpose}</div>
                </td>
              </tr>` : ''}
            </table>
          </td>
        </tr>

        <!-- Instructions -->
        <tr>
          <td style="padding:24px 40px 0;">
            <div style="background:#fdf2f8;border:1px solid #fbcfe8;border-radius:8px;padding:18px 20px;font-size:13px;color:#831843;line-height:1.8;">
              &#128204; <strong>Please arrive 15 minutes early</strong> to allow time for room setup.<br/>
              &#128273; Collect your room access key from the <strong>reception desk</strong> on arrival.<br/>
              &#128222; For assistance, contact us at <strong>${contactEmail}</strong>
            </div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:36px 40px;margin-top:16px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="border-top:1px solid #e5e7eb;padding-top:24px;">
                  <div style="font-size:13px;color:#9ca3af;">Best regards,</div>
                  <div style="font-size:16px;font-weight:700;color:#18181b;margin-top:4px;">${brandName}</div>
                  <div style="font-size:12px;color:#b0b7c3;margin-top:8px;">${contactEmail} &nbsp;|&nbsp; ${website}</div>
                </td>
                <td align="right" style="border-top:1px solid #e5e7eb;padding-top:24px;vertical-align:bottom;">
                  <span style="font-size:22px;font-weight:900;color:#db2777;letter-spacing:2px;">${shortName}</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

      </table>
      <p style="color:#b0b7c3;font-size:11px;margin-top:20px;">This is an automated message. Please do not reply directly to this email.</p>
    </td></tr>
  </table>
</body>
</html>`
}

/** Builds the rejection email HTML string */
function buildRejectionHtml({ customerName, room, date, start, end, rejectionReason }) {
  const reason = rejectionReason || 'The requested time slot is unavailable or conflicts with an existing booking.'
  const safeName = escapeHtml(customerName)
  const safeRoom = escapeHtml(room)
  const safeDate = escapeHtml(date)
  const safeStart = escapeHtml(start)
  const safeEnd = escapeHtml(end)
  const safeReason = escapeHtml(reason)
  const brandName = escapeHtml(BRAND.name)
  const shortName = escapeHtml(BRAND.shortName)
  const contactEmail = escapeHtml(BRAND.contactEmail)
  const website = escapeHtml(BRAND.website)

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Event Request Update</title>
</head>
<body style="margin:0;padding:0;background:#f0f2f5;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.09);">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#18181b 0%,#3f3f46 100%);padding:36px 40px;text-align:center;">
            <div style="font-size:30px;font-weight:900;color:#f472b6;letter-spacing:3px;">${shortName}</div>
            <div style="font-size:11px;color:rgba(255,255,255,0.55);letter-spacing:4px;text-transform:uppercase;margin-top:4px;">${brandName}</div>
          </td>
        </tr>

        <!-- Badge -->
        <tr>
          <td style="padding:32px 40px 0;text-align:center;">
            <span style="display:inline-block;background:#fee2e2;color:#dc2626;padding:10px 28px;border-radius:999px;font-weight:700;font-size:13px;letter-spacing:1px;">&#10007; &nbsp;REQUEST NOT APPROVED</span>
          </td>
        </tr>

        <!-- Greeting -->
        <tr>
          <td style="padding:28px 40px 0;">
            <h2 style="color:#18181b;font-size:21px;margin:0 0 14px 0;">Dear ${safeName},</h2>
            <p style="color:#52525b;font-size:15px;line-height:1.75;margin:0;">
              Thank you for your interest in using ${brandName} facilities. After careful review, we regret to inform you that your event request could <strong style="color:#dc2626;">not be approved</strong> at this time.
            </p>
          </td>
        </tr>

        <!-- Request Details Card -->
        <tr>
          <td style="padding:24px 40px 0;">
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border-radius:10px;border-left:5px solid #dc2626;overflow:hidden;">
              <tr>
                <td style="padding:16px 24px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Room Requested</div>
                  <div style="font-size:17px;font-weight:700;color:#18181b;margin-top:5px;">${safeRoom}</div>
                </td>
              </tr>
              <tr>
                <td style="padding:16px 24px;border-bottom:1px solid #e5e7eb;">
                  <div style="font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Date</div>
                  <div style="font-size:17px;font-weight:700;color:#18181b;margin-top:5px;">${safeDate}</div>
                </td>
              </tr>
              <tr>
                <td style="padding:16px 24px;">
                  <div style="font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Time</div>
                  <div style="font-size:17px;font-weight:700;color:#18181b;margin-top:5px;">${safeStart} &ndash; ${safeEnd}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Rejection Reason -->
        <tr>
          <td style="padding:24px 40px 0;">
            <div style="background:#fdf2f8;border:1px solid #fbcfe8;border-radius:8px;padding:20px 24px;">
              <div style="font-size:11px;font-weight:700;color:#be185d;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;">Reason for Rejection</div>
              <p style="color:#3f3f46;font-size:15px;margin:0;line-height:1.75;">${safeReason}</p>
            </div>
          </td>
        </tr>

        <!-- Apology -->
        <tr>
          <td style="padding:24px 40px 0;">
            <p style="color:#6b7280;font-size:14px;line-height:1.8;margin:0;">
              We sincerely apologize for any inconvenience this may cause. You are welcome to submit a new request with an alternate date or time — our team will do their best to accommodate you.
              <br/><br/>
              Thank you for your understanding and continued support of ${brandName}.
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:36px 40px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="border-top:1px solid #e5e7eb;padding-top:24px;">
                  <div style="font-size:13px;color:#9ca3af;">Best regards,</div>
                  <div style="font-size:16px;font-weight:700;color:#18181b;margin-top:4px;">${brandName}</div>
                  <div style="font-size:12px;color:#b0b7c3;margin-top:8px;">${contactEmail} &nbsp;|&nbsp; ${website}</div>
                </td>
                <td align="right" style="border-top:1px solid #e5e7eb;padding-top:24px;vertical-align:bottom;">
                  <span style="font-size:22px;font-weight:900;color:#db2777;letter-spacing:2px;">${shortName}</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

      </table>
      <p style="color:#b0b7c3;font-size:11px;margin-top:20px;">This is an automated message. Please do not reply directly to this email.</p>
    </td></tr>
  </table>
</body>
</html>`
}
