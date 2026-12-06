/**
 * test-email.js
 * -------------
 * Standalone script to verify Microsoft Graph API email setup.
 * Run with: node test-email.js
 */

'use strict'

try {
  require('dotenv').config({ path: '.env.local' })
} catch {
  console.warn('⚠️  dotenv not found. Falling back to existing process.env.\n')
}

const TENANT_ID = process.env.AZURE_TENANT_ID
const CLIENT_ID = process.env.AZURE_CLIENT_ID
const CLIENT_SECRET = process.env.AZURE_CLIENT_SECRET
const SENDER = process.env.MS365_EMAIL || process.env.OUTLOOK_USER

if (!TENANT_ID || !CLIENT_ID || !CLIENT_SECRET || !SENDER) {
  console.error('❌ Missing credentials. Set these in .env.local:')
  console.error('   AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, MS365_EMAIL')
  process.exit(1)
}

async function main() {
  console.log('\n─────────────────────────────────────────────')
  console.log('   Booking App — Microsoft Graph API Test')
  console.log('─────────────────────────────────────────────')
  console.log('  Tenant   :', TENANT_ID)
  console.log('  Client   :', CLIENT_ID)
  console.log('  Sender   :', SENDER)
  console.log('  Send to  :', SENDER, '(self-test)')
  console.log('─────────────────────────────────────────────\n')

  // Step 1: Get OAuth2 token
  process.stdout.write('⏳ Getting access token... ')
  const tokenUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`

  const tokenRes = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  })

  if (!tokenRes.ok) {
    const err = await tokenRes.text()
    console.log('❌ Failed!')
    console.error('  ', err)
    process.exit(1)
  }

  const tokenData = await tokenRes.json()
  console.log('✅ Token acquired!\n')

  // Step 2: Send test email
  process.stdout.write('⏳ Sending test email via Graph API... ')

  const graphUrl = `https://graph.microsoft.com/v1.0/users/${SENDER}/sendMail`

  const emailRes = await fetch(graphUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        subject: '✅ Email System — Graph API Test Successful',
        body: {
          contentType: 'HTML',
          content: `
<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px;">
  <div style="background:#111527;padding:24px;border-radius:8px 8px 0 0;text-align:center;">
    <span style="font-size:24px;font-weight:900;color:#F9BA1C;letter-spacing:3px;">TC</span>
  </div>
  <div style="background:#f9fafb;padding:24px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;">
    <h2 style="color:#111527;margin:0 0 12px;">&#10003; Graph API Email Working!</h2>
    <p style="color:#374151;">Microsoft Graph API is configured correctly. No SMTP needed.</p>
    <p style="color:#374151;">The system can now send:</p>
    <ul style="color:#374151;"><li>Acceptance emails</li><li>Rejection emails</li><li>Custom emails</li></ul>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;"/>
    <p style="color:#9ca3af;font-size:12px;">Tested at: ${new Date().toISOString()}</p>
  </div>
</div>`,
        },
        toRecipients: [{ emailAddress: { address: SENDER } }],
      },
      saveToSentItems: true,
    }),
  })

  if (!emailRes.ok) {
    const err = await emailRes.text()
    console.log('❌ Failed!')
    console.error('  Status:', emailRes.status)
    console.error('  ', err)
    process.exit(1)
  }

  console.log('✅ Sent!')
  console.log(`\n🎉 Check inbox at: ${SENDER}\n`)
}

main().catch(err => {
  console.error('Unexpected error:', err)
  process.exit(1)
})
