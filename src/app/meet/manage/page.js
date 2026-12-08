'use client'

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  User,
  Building2,
  Mail,
  Video,
  MapPin,
  ArrowLeft,
  RefreshCw,
  PlusCircle,
  Send,
  Link2,
} from 'lucide-react'

function formatTime12h(time24) {
  if (!time24) return ''
  const [hStr, mStr] = time24.split(':')
  const h = parseInt(hStr, 10)
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${mStr} ${period}`
}

function timeToMins(t) {
  const [h, m] = String(t || '00:00').split(':').map(Number)
  return h * 60 + m
}

function formatDuration(start, end) {
  if (!start || !end) return ''
  const diff = timeToMins(end) - timeToMins(start)
  if (diff <= 0) return ''
  const hrs = Math.floor(diff / 60)
  const mins = diff % 60
  if (hrs === 0) return `${mins} mins`
  if (mins === 0) return hrs === 1 ? '1 hour' : `${hrs} hours`
  return `${hrs}.5 hours`
}

function ManageMeetingsContent() {
  const searchParams = useSearchParams()
  const queryId = searchParams.get('id')
  const queryAction = searchParams.get('action')
  const queryToken = searchParams.get('token')

  const [activeTab, setActiveTab] = useState('requests') // 'requests' | 'direct'
  const [meetings, setMeetings] = useState([])
  const [hostEmail, setHostEmail] = useState('')
  const [assistantEmail, setAssistantEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [processingId, setProcessingId] = useState(null)
  const [banner, setBanner] = useState(null)
  const [autoTriggered, setAutoTriggered] = useState(false)
  // Signed-in staff see everything; a one-click email link (id + token) sees one request.
  const [isAdmin, setIsAdmin] = useState(false)

  // Per-request link / location inputs for the Assistant
  const [confirmInputs, setConfirmInputs] = useState({})

  // Direct scheduling state for Assistant
  const [directDate, setDirectDate] = useState(() => {
    const d = new Date()
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-')
  })
  const [directSlots, setDirectSlots] = useState([])
  const [loadingDirectSlots, setLoadingDirectSlots] = useState(false)
  const [directStart, setDirectStart] = useState('')
  const [directEnd, setDirectEnd] = useState('')
  const [directType, setDirectType] = useState('in-person')
  const [directLink, setDirectLink] = useState('')
  const [directLocation, setDirectLocation] = useState('')
  const [directName, setDirectName] = useState('')
  const [directOrg, setDirectOrg] = useState('')
  const [directEmail, setDirectEmail] = useState('')
  const [directNotes, setDirectNotes] = useState('')
  const [directSubmitting, setDirectSubmitting] = useState(false)

  const [sendingDigest, setSendingDigest] = useState(false)

  const loadRequests = useCallback(async () => {
    setLoading(true)
    try {
      const url =
        queryId && queryToken
          ? `/api/meet/requests?id=${encodeURIComponent(queryId)}&token=${encodeURIComponent(queryToken)}`
          : '/api/meet/requests'
      const res = await fetch(url, { cache: 'no-store' })
      if (res.status === 401) {
        window.location.href = '/admin/login?next=' + encodeURIComponent('/meet/manage')
        return
      }
      const data = await res.json()
      if (res.ok) {
        setIsAdmin(Boolean(data.isAdmin))
        setMeetings(data.meetings || [])
        if (data.hostEmail) setHostEmail(data.hostEmail)
        if (data.assistantEmail) setAssistantEmail(data.assistantEmail)
      }
    } catch (err) {
      console.error('Failed to load meeting requests:', err)
    } finally {
      setLoading(false)
    }
  }, [queryId, queryToken])

  useEffect(() => {
    loadRequests()
  }, [loadRequests])

  const handleLogout = async () => {
    await fetch('/api/auth', { method: 'DELETE' })
    window.location.href = '/admin/login'
  }

  const loadDirectSlots = useCallback(async dateStr => {
    if (!dateStr) return
    setLoadingDirectSlots(true)
    try {
      const res = await fetch(
        `/api/meet/availability?date=${dateStr}&allowImmediate=true`,
        { cache: 'no-store' }
      )
      const data = await res.json()
      if (res.ok) {
        setDirectSlots(data.slots || [])
      }
    } catch (err) {
      console.error('Failed to load direct availability:', err)
    } finally {
      setLoadingDirectSlots(false)
    }
  }, [])

  useEffect(() => {
    if (activeTab === 'direct' && directDate) {
      setDirectStart('')
      setDirectEnd('')
      loadDirectSlots(directDate)
    }
  }, [activeTab, directDate, loadDirectSlots])

  const directValidEndOptions = useMemo(() => {
    if (!directStart) return []
    const startIdx = directSlots.findIndex(s => s.start === directStart)
    if (startIdx === -1) return []
    const opts = []
    for (let i = startIdx; i < directSlots.length; i++) {
      const slot = directSlots[i]
      if (!slot.available) break
      opts.push({
        end: slot.end,
        durationLabel: formatDuration(directStart, slot.end),
      })
    }
    return opts
  }, [directStart, directSlots])

  const handleDecision = useCallback(
    async (
      id,
      action,
      token = null,
      { meetingLink = '', meetingLocation = '', declineReason = '' } = {}
    ) => {
      setProcessingId(id)
      setBanner(null)
      try {
        const res = await fetch('/api/meet/requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id,
            action,
            token,
            meetingLink,
            meetingLocation,
            declineReason,
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          throw new Error(data.error || 'Could not process request.')
        }

        setBanner({
          type: action === 'accept' ? 'success' : 'info',
          text:
            action === 'accept'
              ? `Confirmed! Meeting with ${data.meeting.name} is now scheduled on ${hostEmail}'s Outlook Calendar and confirmation emails have been sent.`
              : `Meeting request from ${data.meeting.name} has been declined.`,
        })
        await loadRequests()
      } catch (err) {
        setBanner({
          type: 'error',
          text: err.message,
        })
      } finally {
        setProcessingId(null)
      }
    },
    [hostEmail, loadRequests]
  )

  // Handle 1-click email decline link (?id=...&action=decline&token=...)
  useEffect(() => {
    if (!autoTriggered && queryId && queryAction === 'decline') {
      setAutoTriggered(true)
      handleDecision(queryId, 'decline', queryToken)
    }
  }, [autoTriggered, queryId, queryAction, queryToken, handleDecision])

  const handleDirectScheduleSubmit = async e => {
    e.preventDefault()
    if (!directStart || !directEnd) {
      setBanner({
        type: 'error',
        text: 'Please select a start time and duration/end time.',
      })
      return
    }
    if (directType === 'online' && !directLink.trim()) {
      setBanner({
        type: 'error',
        text: 'Please enter the Online Meeting Link.',
      })
      return
    }
    if (directType === 'in-person' && !directLocation.trim()) {
      setBanner({
        type: 'error',
        text: 'Please state the In-Person Meeting Place / Location.',
      })
      return
    }

    setDirectSubmitting(true)
    setBanner(null)
    try {
      const res = await fetch('/api/meet/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          directSchedule: true,
          name: directName,
          organization: directOrg,
          email: directEmail,
          notes: directNotes,
          date: directDate,
          start: directStart,
          end: directEnd,
          meetingType: directType,
          meetingLink: directLink,
          meetingLocation: directLocation,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to schedule meeting directly.')
      }

      setBanner({
        type: 'success',
        text: `Meeting with ${data.meeting.name} (${data.meeting.date}, ${data.meeting.start}–${data.meeting.end}) has been scheduled directly on ${hostEmail}'s calendar and confirmation emails have been sent!`,
      })

      setDirectName('')
      setDirectOrg('')
      setDirectEmail('')
      setDirectNotes('')
      setDirectLink('')
      setDirectLocation('')
      setDirectStart('')
      setDirectEnd('')
      await loadDirectSlots(directDate)
      await loadRequests()
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.message,
      })
    } finally {
      setDirectSubmitting(false)
    }
  }

  const handleSendDailyDigestNow = async () => {
    setSendingDigest(true)
    setBanner(null)
    try {
      const res = await fetch('/api/meet/daily-digest', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Could not send daily schedule digest.')
      }
      setBanner({
        type: 'success',
        text: `Tomorrow's schedule (${data.date}, ${data.meetingCount} meeting${
          data.meetingCount === 1 ? '' : 's'
        }) has been emailed to ${data.sentTo}!`,
      })
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.message,
      })
    } finally {
      setSendingDigest(false)
    }
  }

  const pendingList = meetings.filter(m => m.status === 'pending')
  const historyList = meetings.filter(m => m.status !== 'pending')

  return (
    <div
      style={{
        minHeight: '100vh',
        background:
          'radial-gradient(ellipse at 85% 0%, rgba(219,39,119,0.22) 0%, transparent 45%), radial-gradient(ellipse at 70% 20%, #27272a 0%, #18181b 60%, #09090b 100%)',
        padding: '44px 20px 80px',
      }}
    >
      <div style={{ maxWidth: '1040px', margin: '0 auto' }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            marginBottom: '22px',
          }}
        >
          <div>
            <div className="eb" style={{ marginBottom: '6px', color: 'var(--gl)' }}>
              EXECUTIVE ASSISTANT PORTAL ({assistantEmail}) &bull; GM CALENDAR ({hostEmail})
            </div>
            <h1
              className="sf"
              style={{
                color: '#fff',
                fontSize: 'clamp(26px, 3.5vw, 36px)',
              }}
            >
              Assistant Scheduling &amp; Approvals
            </h1>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            {isAdmin && (
            <button
              type="button"
              disabled={sendingDigest}
              onClick={handleSendDailyDigestNow}
              title="Automatically runs at 4:45 PM daily, or click to send now"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'rgba(219,39,119,0.16)',
                color: '#f472b6',
                border: '1px solid rgba(219,39,119,0.45)',
                padding: '10px 16px',
                borderRadius: '999px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: sendingDigest ? 'not-allowed' : 'pointer',
              }}
            >
              <Send size={14} />
              {sendingDigest
                ? 'Sending Schedule...'
                : 'Email Next-Day Schedule to GM Now (Auto 4:45 PM)'}
            </button>
            )}

            <Link
              href="/meet"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#fff',
                color: 'var(--n)',
                padding: '10px 18px',
                borderRadius: '999px',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              <ArrowLeft size={14} />
              Public Booking Link
            </Link>

            {isAdmin && (
              <button
                type="button"
                onClick={handleLogout}
                style={{
                  background: 'transparent',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.35)',
                  padding: '10px 18px',
                  borderRadius: '999px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Sign out
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '10px',
            marginBottom: '24px',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '12px 22px',
              borderRadius: '999px',
              border: 'none',
              background:
                activeTab === 'requests' ? 'var(--g)' : 'rgba(255,255,255,0.1)',
              color: '#fff',
              fontWeight: 700,
              fontSize: '13.5px',
              cursor: 'pointer',
            }}
          >
            <Clock size={16} />
            Pending Requests ({pendingList.length}) &amp; History
          </button>

          {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('direct')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '12px 22px',
              borderRadius: '999px',
              border: 'none',
              background:
                activeTab === 'direct' ? 'var(--g)' : 'rgba(255,255,255,0.1)',
              color: '#fff',
              fontWeight: 700,
              fontSize: '13.5px',
              cursor: 'pointer',
            }}
          >
            <PlusCircle size={16} />
            Schedule a Meeting Directly
          </button>
          )}
        </div>

        {banner && (
          <div
            style={{
              background:
                banner.type === 'success'
                  ? '#dcfce7'
                  : banner.type === 'error'
                  ? '#fee2e2'
                  : '#ede9fe',
              color:
                banner.type === 'success'
                  ? '#15803d'
                  : banner.type === 'error'
                  ? '#dc2626'
                  : '#6d28d9',
              padding: '16px 20px',
              borderRadius: '14px',
              fontWeight: 600,
              fontSize: '14.5px',
              marginBottom: '24px',
            }}
          >
            {banner.text}
          </div>
        )}

        {activeTab === 'direct' ? (
          /* ─── Assistant Direct Scheduling Panel ─── */
          <div
            style={{
              background: '#fff',
              borderRadius: '18px',
              padding: '32px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
            }}
          >
            <h2
              className="sf"
              style={{
                fontSize: '24px',
                color: 'var(--n)',
                marginBottom: '6px',
              }}
            >
              Schedule a Meeting Directly (Assistant)
            </h2>
            <p
              style={{
                color: 'var(--m)',
                fontSize: '14px',
                marginBottom: '24px',
              }}
            >
              Directly schedule and confirm an Online or In-Person meeting on{' '}
              <strong>{hostEmail}</strong>&apos;s Outlook calendar and send
              immediate confirmation emails.
            </p>

            <form onSubmit={handleDirectScheduleSubmit}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: '20px',
                  marginBottom: '20px',
                }}
              >
                {/* Date Picker */}
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="direct-date">
                    <Calendar
                      size={13}
                      style={{
                        display: 'inline',
                        verticalAlign: '-2px',
                        marginRight: '5px',
                      }}
                    />
                    1. Meeting Date *
                  </label>
                  <input
                    id="direct-date"
                    type="date"
                    required
                    value={directDate}
                    onChange={e => setDirectDate(e.target.value)}
                  />
                </div>

                {/* Format Toggle */}
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--n)',
                      marginBottom: '8px',
                    }}
                  >
                    2. Meeting Format *
                  </label>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '10px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setDirectType('in-person')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '11px 12px',
                        borderRadius: '8px',
                        border:
                          directType === 'in-person'
                            ? '2px solid var(--n)'
                            : '1px solid var(--ln)',
                        background:
                          directType === 'in-person' ? 'var(--n)' : '#fff',
                        color:
                          directType === 'in-person' ? 'var(--gl)' : 'var(--n)',
                        fontWeight: 700,
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      <MapPin size={15} />
                      In-Person
                    </button>

                    <button
                      type="button"
                      onClick={() => setDirectType('online')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '11px 12px',
                        borderRadius: '8px',
                        border:
                          directType === 'online'
                            ? '2px solid var(--n)'
                            : '1px solid var(--ln)',
                        background:
                          directType === 'online' ? 'var(--n)' : '#fff',
                        color:
                          directType === 'online' ? 'var(--gl)' : 'var(--n)',
                        fontWeight: 700,
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      <Video size={15} />
                      Online
                    </button>
                  </div>
                </div>
              </div>

              {/* Start Time & End Time Selection */}
              <div
                style={{
                  background: 'var(--s)',
                  borderRadius: '14px',
                  padding: '18px 20px',
                  marginBottom: '20px',
                  border: '1px solid var(--ln)',
                }}
              >
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--n)',
                    marginBottom: '10px',
                  }}
                >
                  3. Select Start Time &amp; Duration on {directDate}:
                </div>

                {loadingDirectSlots ? (
                  <div style={{ color: 'var(--m)', fontSize: '13.5px' }}>
                    Checking {hostEmail} Outlook calendar...
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          'repeat(auto-fill, minmax(100px, 1fr))',
                        gap: '8px',
                        marginBottom: directStart ? '14px' : 0,
                      }}
                    >
                      {directSlots.map(slot => {
                        const isPicked = directStart === slot.start
                        const isBusy = !slot.available
                        return (
                          <button
                            key={slot.start}
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDirectStart(slot.start)
                              setDirectEnd(slot.end)
                            }}
                            style={{
                              padding: '8px 6px',
                              borderRadius: '8px',
                              border: isPicked
                                ? '2px solid var(--n)'
                                : '1px solid var(--ln)',
                              background: isPicked
                                ? 'var(--n)'
                                : isBusy
                                ? '#f3f4f6'
                                : '#fff',
                              color: isPicked
                                ? 'var(--gl)'
                                : isBusy
                                ? '#9ca3af'
                                : 'var(--n)',
                              fontWeight: 700,
                              fontSize: '12.5px',
                              cursor: isBusy ? 'not-allowed' : 'pointer',
                              textDecoration: isBusy ? 'line-through' : 'none',
                            }}
                          >
                            {formatTime12h(slot.start)}
                          </button>
                        )
                      })}
                    </div>

                    {directStart && directValidEndOptions.length > 0 && (
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            color: 'var(--n)',
                            marginBottom: '6px',
                          }}
                        >
                          End Time &amp; Duration:
                        </label>
                        <select
                          value={directEnd}
                          onChange={e => setDirectEnd(e.target.value)}
                          style={{
                            width: '100%',
                            maxWidth: '360px',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: '1px solid var(--ln)',
                            background: '#fff',
                            fontWeight: 700,
                            fontSize: '13.5px',
                          }}
                        >
                          {directValidEndOptions.map(opt => (
                            <option key={opt.end} value={opt.end}>
                              {formatTime12h(directStart)} –{' '}
                              {formatTime12h(opt.end)} ({opt.durationLabel})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Place / Link Input */}
              <div className="input-group">
                {directType === 'online' ? (
                  <>
                    <label htmlFor="direct-link">
                      <Link2
                        size={13}
                        style={{
                          display: 'inline',
                          verticalAlign: '-2px',
                          marginRight: '5px',
                        }}
                      />
                      Online Meeting Link *
                    </label>
                    <input
                      id="direct-link"
                      type="url"
                      required
                      placeholder="https://teams.microsoft.com/l/meetup-join/..."
                      value={directLink}
                      onChange={e => setDirectLink(e.target.value)}
                    />
                  </>
                ) : (
                  <>
                    <label htmlFor="direct-location">
                      <MapPin
                        size={13}
                        style={{
                          display: 'inline',
                          verticalAlign: '-2px',
                          marginRight: '5px',
                        }}
                      />
                      Meeting Location / Place *
                    </label>
                    <input
                      id="direct-location"
                      type="text"
                      required
                      placeholder="e.g. Head Office - 3rd Floor, GM Meeting Room"
                      value={directLocation}
                      onChange={e => setDirectLocation(e.target.value)}
                    />
                  </>
                )}
              </div>

              {/* Attendee Details */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '14px',
                }}
              >
                <div className="input-group">
                  <label htmlFor="direct-name">Attendee Name *</label>
                  <input
                    id="direct-name"
                    type="text"
                    required
                    placeholder="Full name"
                    value={directName}
                    onChange={e => setDirectName(e.target.value)}
                  />
                </div>

                <div className="input-group">
                  <label htmlFor="direct-org">Organization (Optional)</label>
                  <input
                    id="direct-org"
                    type="text"
                    placeholder="Company or organization"
                    value={directOrg}
                    onChange={e => setDirectOrg(e.target.value)}
                  />
                </div>

                <div className="input-group">
                  <label htmlFor="direct-email">Attendee Email *</label>
                  <input
                    id="direct-email"
                    type="email"
                    required
                    placeholder="attendee@example.com"
                    value={directEmail}
                    onChange={e => setDirectEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="input-group">
                <label htmlFor="direct-notes">Topic / Notes (Optional)</label>
                <input
                  id="direct-notes"
                  type="text"
                  placeholder="Meeting agenda or notes"
                  value={directNotes}
                  onChange={e => setDirectNotes(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="cta"
                disabled={!directStart || !directEnd || directSubmitting}
                style={{
                  padding: '14px 32px',
                  fontSize: '14px',
                  opacity:
                    !directStart || !directEnd || directSubmitting ? 0.6 : 1,
                }}
              >
                {directSubmitting
                  ? 'Scheduling on Outlook Calendar...'
                  : 'Confirm & Schedule Meeting Directly'}
              </button>
            </form>
          </div>
        ) : (
          /* ─── Pending Requests & History View ─── */
          <>
            <div
              style={{
                background: '#fff',
                borderRadius: '18px',
                padding: '28px',
                marginBottom: '28px',
                boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '16px',
                }}
              >
                <h2
                  className="sf"
                  style={{
                    fontSize: '22px',
                    color: 'var(--n)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <Clock size={20} color="#db2777" />
                  Pending Assistant Confirmation ({pendingList.length})
                </h2>

                <button
                  type="button"
                  onClick={loadRequests}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: 'var(--s)',
                    border: '1px solid var(--ln)',
                    padding: '7px 14px',
                    borderRadius: '999px',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RefreshCw size={13} />
                  Refresh
                </button>
              </div>

              {loading ? (
                <p style={{ color: 'var(--m)', fontSize: '14.5px' }}>
                  Loading meeting requests...
                </p>
              ) : pendingList.length === 0 ? (
                <div
                  style={{
                    background: 'var(--s)',
                    borderRadius: '12px',
                    padding: '24px',
                    textAlign: 'center',
                    color: 'var(--m)',
                    fontSize: '14.5px',
                  }}
                >
                  No pending meeting requests right now.
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '18px',
                  }}
                >
                  {pendingList.map(req => {
                    const isOnline = req.meetingType === 'online'
                    const inputVal = confirmInputs[req.id] || ''
                    const isHighlighted = queryId === req.id

                    return (
                      <div
                        key={req.id}
                        style={{
                          background: isHighlighted ? '#fdf2f8' : 'var(--s)',
                          borderRadius: '14px',
                          padding: '22px 24px',
                          borderLeft: '4px solid var(--g)',
                          border: isHighlighted
                            ? '2px solid var(--g)'
                            : undefined,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: '12px',
                            marginBottom: '14px',
                          }}
                        >
                          <div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                flexWrap: 'wrap',
                                marginBottom: '6px',
                              }}
                            >
                              <span
                                style={{
                                  fontSize: '17px',
                                  fontWeight: 700,
                                  color: 'var(--n)',
                                }}
                              >
                                <User
                                  size={15}
                                  style={{
                                    display: 'inline',
                                    verticalAlign: '-2px',
                                    marginRight: '6px',
                                  }}
                                />
                                {req.name}
                              </span>

                              {req.organization && (
                                <span
                                  style={{
                                    fontWeight: 600,
                                    color: 'var(--m)',
                                    fontSize: '14px',
                                  }}
                                >
                                  <Building2
                                    size={13}
                                    style={{
                                      display: 'inline',
                                      verticalAlign: '-2px',
                                      marginRight: '4px',
                                    }}
                                  />
                                  {req.organization}
                                </span>
                              )}

                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '3px 11px',
                                  borderRadius: '999px',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  background: isOnline ? '#ccfbf1' : '#ede9fe',
                                  color: isOnline ? '#0f766e' : '#6d28d9',
                                }}
                              >
                                {isOnline ? (
                                  <>
                                    <Video size={12} /> Online Interview / Meeting
                                  </>
                                ) : (
                                  <>
                                    <MapPin size={12} /> In-Person Interview / Meeting
                                  </>
                                )}
                              </span>
                            </div>

                            <div
                              style={{
                                fontSize: '14px',
                                color: 'var(--n)',
                                fontWeight: 600,
                                marginBottom: '4px',
                              }}
                            >
                              <Calendar
                                size={14}
                                style={{
                                  display: 'inline',
                                  verticalAlign: '-2px',
                                  marginRight: '6px',
                                  color: '#be185d',
                                }}
                              />
                              {req.date} &bull; {formatTime12h(req.start)} –{' '}
                              {formatTime12h(req.end)}
                              {req.durationLabel
                                ? ` (${req.durationLabel})`
                                : ''}
                            </div>

                            <div
                              style={{ fontSize: '13.5px', color: 'var(--m)' }}
                            >
                              <Mail
                                size={13}
                                style={{
                                  display: 'inline',
                                  verticalAlign: '-2px',
                                  marginRight: '6px',
                                }}
                              />
                              {req.email}
                            </div>

                            {req.notes && (
                              <div
                                style={{
                                  marginTop: '8px',
                                  fontSize: '13.5px',
                                  color: 'var(--ink)',
                                  background: '#fff',
                                  padding: '8px 12px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--ln)',
                                }}
                              >
                                <strong>Topic:</strong> {req.notes}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Assistant Input: Online Link OR In-Person Place */}
                        <div
                          style={{
                            background: '#fff',
                            padding: '14px 16px',
                            borderRadius: '10px',
                            border: '1px solid var(--ln)',
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'flex-end',
                            gap: '12px',
                          }}
                        >
                          <div style={{ flex: '1 1 280px' }}>
                            <label
                              style={{
                                display: 'block',
                                fontSize: '12px',
                                fontWeight: 700,
                                color: 'var(--n)',
                                marginBottom: '6px',
                              }}
                            >
                              {isOnline ? (
                                <>
                                  <Link2
                                    size={13}
                                    style={{
                                      display: 'inline',
                                      verticalAlign: '-2px',
                                      marginRight: '5px',
                                      color: '#0f766e',
                                    }}
                                  />
                                  Paste Online Meeting Link to Confirm *
                                </>
                              ) : (
                                <>
                                  <MapPin
                                    size={13}
                                    style={{
                                      display: 'inline',
                                      verticalAlign: '-2px',
                                      marginRight: '5px',
                                      color: '#be185d',
                                    }}
                                  />
                                  State In-Person Meeting Place / Location to Confirm *
                                </>
                              )}
                            </label>
                            <input
                              type={isOnline ? 'url' : 'text'}
                              placeholder={
                                isOnline
                                  ? 'https://teams.microsoft.com/l/meetup-join/...'
                                  : 'e.g. Main Office - 3rd Floor, GM Meeting Room'
                              }
                              value={inputVal}
                              onChange={e =>
                                setConfirmInputs(prev => ({
                                  ...prev,
                                  [req.id]: e.target.value,
                                }))
                              }
                              style={{
                                width: '100%',
                                padding: '10px 14px',
                                borderRadius: '8px',
                                border: '1px solid var(--ln)',
                                fontSize: '13.5px',
                              }}
                            />
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              gap: '10px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <button
                              type="button"
                              disabled={processingId === req.id}
                              onClick={() =>
                                handleDecision(req.id, 'accept', req.id === queryId ? queryToken : null, {
                                  meetingLink: isOnline ? inputVal : '',
                                  meetingLocation: !isOnline ? inputVal : '',
                                })
                              }
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                background: '#16a34a',
                                color: '#fff',
                                border: 'none',
                                padding: '11px 20px',
                                borderRadius: '999px',
                                fontWeight: 700,
                                fontSize: '13px',
                                cursor:
                                  processingId === req.id
                                    ? 'not-allowed'
                                    : 'pointer',
                              }}
                            >
                              <CheckCircle2 size={16} />
                              {processingId === req.id
                                ? 'Confirming...'
                                : 'Confirm & Schedule'}
                            </button>

                            <button
                              type="button"
                              disabled={processingId === req.id}
                              onClick={() => {
                                const reason = window.prompt(
                                  'Optional note/reason for declining (leave blank if none):',
                                  ''
                                )
                                if (reason !== null) {
                                  handleDecision(req.id, 'decline', req.id === queryId ? queryToken : null, {
                                    declineReason: reason,
                                  })
                                }
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                background: '#fee2e2',
                                color: '#dc2626',
                                border: '1px solid #fecaca',
                                padding: '11px 20px',
                                borderRadius: '999px',
                                fontWeight: 700,
                                fontSize: '13px',
                                cursor:
                                  processingId === req.id
                                    ? 'not-allowed'
                                    : 'pointer',
                              }}
                            >
                              <XCircle size={16} />
                              Decline
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Processed Requests History */}
            <div
              style={{
                background: '#fff',
                borderRadius: '18px',
                padding: '28px',
                boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
              }}
            >
              <h2
                className="sf"
                style={{
                  fontSize: '20px',
                  color: 'var(--n)',
                  marginBottom: '16px',
                }}
              >
                Confirmed &amp; Declined History ({historyList.length})
              </h2>

              {historyList.length === 0 ? (
                <p style={{ color: 'var(--m)', fontSize: '14px' }}>
                  No processed meetings yet.
                </p>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  {historyList.map(item => {
                    const isApproved =
                      item.status === 'approved' || item.status === 'confirmed'
                    const isOnline = item.meetingType === 'online'
                    return (
                      <div
                        key={item.id}
                        style={{
                          padding: '16px 20px',
                          borderRadius: '12px',
                          border: '1px solid var(--ln)',
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontWeight: 700,
                              color: 'var(--n)',
                              fontSize: '15px',
                            }}
                          >
                            {item.name}{' '}
                            {item.organization ? `(${item.organization})` : ''}{' '}
                            <span
                              style={{
                                fontSize: '11.5px',
                                fontWeight: 700,
                                color: isOnline ? '#0f766e' : '#6d28d9',
                                marginLeft: '6px',
                              }}
                            >
                              [{isOnline ? 'Online' : 'In-Person'}]
                            </span>
                          </div>
                          <div style={{ fontSize: '13.5px', color: 'var(--m)' }}>
                            {item.date} &bull; {formatTime12h(item.start)} –{' '}
                            {formatTime12h(item.end)} &bull; {item.email}
                          </div>
                          {isApproved && !isOnline && item.meetingLocation && (
                            <div
                              style={{
                                fontSize: '12.5px',
                                color: 'var(--n)',
                                marginTop: '3px',
                              }}
                            >
                              <strong>Place:</strong> {item.meetingLocation}
                            </div>
                          )}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                          }}
                        >
                          {isApproved &&
                            (item.meetingLink || item.teamsJoinUrl) && (
                              <a
                                href={item.meetingLink || item.teamsJoinUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  background: '#0f766e',
                                  color: '#fff',
                                  padding: '6px 14px',
                                  borderRadius: '999px',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                }}
                              >
                                <Video size={13} />
                                Meeting Link
                              </a>
                            )}

                          <span
                            style={{
                              padding: '5px 14px',
                              borderRadius: '999px',
                              fontSize: '11.5px',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              background: isApproved ? '#dcfce7' : '#fee2e2',
                              color: isApproved ? '#15803d' : '#dc2626',
                            }}
                          >
                            {isApproved ? 'Confirmed' : 'Declined'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function ManageMeetingsPage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: '60px', textAlign: 'center', color: '#fff' }}>
          Loading...
        </div>
      }
    >
      <ManageMeetingsContent />
    </Suspense>
  )
}
