import fs from 'fs'
import path from 'path'

// DATA_FILE lets the demo use its own store (demo-data.json) so it never touches
// a real data.json. SEED_FILE is only read when the data file does not exist yet.
const dataFilePath = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_FILE || 'data.json')
const seedFilePath = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.SEED_FILE || 'seed.json')

// Initialize data file if it doesn't exist.
// If a seed file is present (used by the demo), start from it.
function initDb() {
  if (!fs.existsSync(dataFilePath)) {
    let initial = { bookings: [], meetings: [], outbox: [] }
    if (fs.existsSync(seedFilePath)) {
      try {
        initial = JSON.parse(fs.readFileSync(seedFilePath, 'utf8'))
        initial = materializeSeed(initial)
        if (!Array.isArray(initial.bookings)) initial.bookings = []
        if (!Array.isArray(initial.meetings)) initial.meetings = []
        if (!Array.isArray(initial.outbox)) initial.outbox = []
      } catch (err) {
        console.error('[db] Failed to read seed.json, starting empty:', err.message)
      }
    }
    fs.writeFileSync(dataFilePath, JSON.stringify(initial, null, 2))
  }
}

function readDbData() {
  initDb()
  const raw = fs.readFileSync(dataFilePath, 'utf8')
  const parsed = JSON.parse(raw)
  if (!Array.isArray(parsed.bookings)) parsed.bookings = []
  if (!Array.isArray(parsed.meetings)) parsed.meetings = []
  if (!Array.isArray(parsed.outbox)) parsed.outbox = []
  return parsed
}

// Convert relative day offsets in a seed file into real dates, so a committed
// demo seed always lands in the future regardless of when it is first run.
function materializeSeed(raw) {
  const clone = JSON.parse(JSON.stringify(raw))
  const pad = n => String(n).padStart(2, '0')
  const ymdFromOffset = offset => {
    const d = new Date()
    d.setDate(d.getDate() + Number(offset || 0))
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }
  for (const list of [clone.bookings, clone.meetings]) {
    if (!Array.isArray(list)) continue
    for (const item of list) {
      if (item && typeof item._dayOffset === 'number') {
        item.date = ymdFromOffset(item._dayOffset)
        delete item._dayOffset
      }
    }
  }
  return clone
}

/**
 * Display name of the person who made a booking. The app stores it as
 * `customer`; older data and seed files used `name`, so fall back to that.
 */
export function bookingCustomerName(booking) {
  return (booking && (booking.customer || booking.name)) || ''
}

export function getBookings() {
  return readDbData().bookings
}

export function saveBooking(booking) {
  const data = readDbData()
  const newBooking = { 
    id: Date.now().toString(), 
    ...booking, 
    status: 'pending',
    created_at: new Date().toISOString()
  }
  data.bookings.push(newBooking)
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2))
  return newBooking
}

/** A meeting record without server-side secrets (safe to send to an admin UI). */
export function withoutMeetingSecrets(meeting) {
  if (!meeting) return meeting
  // eslint-disable-next-line no-unused-vars
  const { actionToken, ...rest } = meeting
  return rest
}

/** The subset of a meeting that may be echoed back to the public requester. */
export function publicMeetingView(meeting) {
  if (!meeting) return meeting
  const { id, name, email, organization, date, start, end, meetingType, durationLabel, timezone, status } = meeting
  return { id, name, email, organization, date, start, end, meetingType, durationLabel, timezone, status }
}

export function getMeetings() {
  return readDbData().meetings
}

export function getMeetingById(id) {
  return readDbData().meetings.find(m => m.id === id) || null
}

export function saveMeeting(meeting) {
  const data = readDbData()
  const newMeeting = {
    id: Date.now().toString() + '-' + Math.random().toString(36).slice(2, 7),
    ...meeting,
    status: meeting.status || 'pending',
    created_at: new Date().toISOString(),
  }
  data.meetings.push(newMeeting)
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2))
  return newMeeting
}

export function updateMeeting(id, updates = {}) {
  const data = readDbData()
  const index = data.meetings.findIndex(m => m.id === id)
  if (index === -1) return null
  data.meetings[index] = {
    ...data.meetings[index],
    ...updates,
    updated_at: new Date().toISOString(),
  }
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2))
  return data.meetings[index]
}

/**
 * Update a booking's status and optionally persist email/rejection metadata.
 * @param {string} id     - Booking ID
 * @param {string} status - New status: 'accepted' | 'rejected'
 * @param {Object} [meta] - Optional metadata to persist
 * @param {string}  [meta.rejectionReason] - Admin-provided reason for rejection
 * @param {boolean} [meta.emailSent]       - Whether confirmation email was sent
 * @param {string}  [meta.emailSentAt]     - ISO timestamp of email send
 * @param {string}  [meta.emailError]      - Error message if email failed
 * @returns {Object|null} Updated booking or null if not found
 */
export function updateBookingStatus(id, status, meta = {}) {
  const data = readDbData()
  const bookings = data.bookings
  const index = bookings.findIndex(b => b.id === id)
  if (index !== -1) {
    bookings[index].status = status

    // Persist rejection reason if provided
    if (meta.rejectionReason !== undefined) {
      bookings[index].rejection_reason = meta.rejectionReason
    }
    // Persist email tracking metadata
    if (meta.emailSent !== undefined) {
      bookings[index].email_sent = meta.emailSent
    }
    if (meta.emailSentAt !== undefined) {
      bookings[index].email_sent_at = meta.emailSentAt
    }
    if (meta.emailError !== undefined) {
      bookings[index].email_error = meta.emailError
    }

    fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2))
    return bookings[index]
  }
  return null
}

// ─── Demo Outbox ─────────────────────────────────────────────────────────────
// In DEMO_MODE, outgoing emails are captured here instead of being sent so the
// demo can show exactly what would have been delivered.

export function getOutbox() {
  return readDbData().outbox
}

export function addOutboxEmail({ to, subject, html, kind = 'email', meta = {} }) {
  const data = readDbData()
  const entry = {
    id: Date.now().toString() + '-' + Math.random().toString(36).slice(2, 7),
    to,
    subject,
    html,
    kind,
    meta,
    created_at: new Date().toISOString(),
  }
  data.outbox.unshift(entry)
  // Keep the demo outbox small and fast.
  data.outbox = data.outbox.slice(0, 50)
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2))
  return entry
}

export function clearOutbox() {
  const data = readDbData()
  data.outbox = []
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2))
  return true
}
