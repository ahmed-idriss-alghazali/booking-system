'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Calendar,
  Clock,
  User,
  Building2,
  Mail,
  FileText,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Video,
  MapPin,
  Link2,
  Check,
  AlertCircle,
  RefreshCw,
} from 'lucide-react'

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

function formatYMD(dateObj) {
  const y = dateObj.getFullYear()
  const m = String(dateObj.getMonth() + 1).padStart(2, '0')
  const d = String(dateObj.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatReadableDate(ymd) {
  if (!ymd) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  const dateObj = new Date(y, m - 1, d)
  return dateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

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

export default function MeetBookingClient({
  initialDate,
  todayStr,
  tomorrowStr,
  minBookableDateStr,
  initialData,
}) {
  const [initY, initM] = (todayStr || initialDate || '2026-10-27')
    .split('-')
    .map(Number)

  const [currentMonth, setCurrentMonth] = useState(
    () => new Date(initY, initM - 1, 1)
  )
  const [selectedDate, setSelectedDate] = useState(initialDate)

  const [slots, setSlots] = useState(initialData?.slots || [])
  const [config, setConfig] = useState(
    initialData?.config || {
      hostName: 'General Manager',
      hostTitle: 'Schedule a Meeting',
      timezone: 'UTC',
      workDays: [0, 1, 2, 3, 4, 6],
    }
  )
  const [graphConnected, setGraphConnected] = useState(
    Boolean(initialData?.graphConnected)
  )
  const [loadingSlots, setLoadingSlots] = useState(!initialData?.slots)

  const [selectedStart, setSelectedStart] = useState('')
  const [selectedEnd, setSelectedEnd] = useState('')

  // Visitor form state
  const [meetingType, setMeetingType] = useState('in-person') // 'in-person' | 'online'
  const [name, setName] = useState('')
  const [organization, setOrganization] = useState('')
  const [email, setEmail] = useState('')
  const [notes, setNotes] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [bookingResult, setBookingResult] = useState(null)
  const [copiedLink, setCopiedLink] = useState(false)

  const isFirstRender = useRef(true)

  const fetchAvailability = useCallback(async dateStr => {
    setLoadingSlots(true)
    setErrorMsg('')
    try {
      const res = await fetch(`/api/meet/availability?date=${dateStr}`, {
        cache: 'no-store',
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Could not load available times.')
      }
      setSlots(data.slots || [])
      if (data.config) {
        setConfig(data.config)
      }
      setGraphConnected(Boolean(data.graphConnected))
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load schedule.')
      setSlots([])
    } finally {
      setLoadingSlots(false)
    }
  }, [])

  useEffect(() => {
    if (
      isFirstRender.current &&
      initialData?.slots &&
      selectedDate === initialDate
    ) {
      isFirstRender.current = false
      return
    }
    isFirstRender.current = false
    if (selectedDate) {
      setSelectedStart('')
      setSelectedEnd('')
      fetchAvailability(selectedDate)
    }
  }, [selectedDate, initialDate, initialData, fetchAvailability])

  const validEndOptions = useMemo(() => {
    if (!selectedStart) return []
    const startIdx = slots.findIndex(s => s.start === selectedStart)
    if (startIdx === -1) return []

    const options = []
    for (let i = startIdx; i < slots.length; i++) {
      const slot = slots[i]
      if (!slot.available) {
        break
      }
      options.push({
        end: slot.end,
        durationLabel: formatDuration(selectedStart, slot.end),
      })
    }
    return options
  }, [selectedStart, slots])

  const handleSelectStart = startStr => {
    setSelectedStart(startStr)
    const slot = slots.find(s => s.start === startStr)
    if (slot) {
      setSelectedEnd(slot.end)
    }
  }

  const handleCopyShareLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2500)
    }
  }

  const handlePrevMonth = () => {
    setCurrentMonth(
      prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
    )
  }

  const handleNextMonth = () => {
    setCurrentMonth(
      prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
    )
  }

  // Helper to build calendar grid cells for any (year, month)
  // Rules:
  //   - Past dates (< todayStr) are disabled
  //   - Current day (todayStr) and Next day (tomorrowStr) are ALWAYS busy
  //   - Fridays (dayOfWeek === 5) are ALWAYS busy
  const buildMonthCells = (y, m) => {
    const firstDayOfWeek = new Date(y, m, 1).getDay()
    const daysInMonth = new Date(y, m + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(null)
    }
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const cellDate = new Date(y, m, dayNum)
      const ymd = formatYMD(cellDate)
      const dayOfWeek = cellDate.getDay()
      const isPast = ymd < (todayStr || initialDate)
      const isTodayOrTomorrow =
        ymd === todayStr ||
        ymd === tomorrowStr ||
        (minBookableDateStr && ymd < minBookableDateStr)
      const isFriday = dayOfWeek === 5
      const isWorkDay = !isFriday && config.workDays.includes(dayOfWeek)
      const isBusyDay = !isPast && (isTodayOrTomorrow || isFriday || !isWorkDay)

      cells.push({
        dayNum,
        ymd,
        disabled: isPast || isBusyDay,
        isBusyDay,
        isToday: ymd === todayStr,
      })
    }
    return cells
  }

  const year = currentMonth.getFullYear()
  const month = currentMonth.getMonth()
  const calendarCells = buildMonthCells(year, month)

  const nextMonthDate = new Date(year, month + 1, 1)
  const nextYear = nextMonthDate.getFullYear()
  const nextMonth = nextMonthDate.getMonth()
  const nextMonthCells = buildMonthCells(nextYear, nextMonth)

  const handleSubmit = async e => {
    e.preventDefault()
    if (!selectedStart || !selectedEnd) {
      setErrorMsg('Please choose a start time and duration/end time.')
      return
    }
    setSubmitting(true)
    setErrorMsg('')

    try {
      const res = await fetch('/api/meet/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          organization,
          email,
          notes,
          meetingType,
          date: selectedDate,
          start: selectedStart,
          end: selectedEnd,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        if (res.status === 409) {
          fetchAvailability(selectedDate)
          setSelectedStart('')
          setSelectedEnd('')
        }
        throw new Error(data.error || 'Could not submit meeting request.')
      }

      setBookingResult(data)
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const availableCount = slots.filter(s => s.available).length

  return (
    <div
      style={{
        minHeight: '100vh',
        background:
          'radial-gradient(ellipse at 85% 0%, rgba(219,39,119,0.22) 0%, transparent 45%), radial-gradient(ellipse at 70% 20%, #27272a 0%, #18181b 60%, #09090b 100%)',
        padding: '48px 20px 70px',
      }}
    >
      <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
        {/* Top Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            marginBottom: '28px',
          }}
        >
          <div>
            <div className="eb" style={{ marginBottom: '6px', color: 'var(--gl)' }}>
              MEETING RESERVATION &bull; ONLINE OR IN-PERSON
            </div>
            <h1
              className="sf"
              style={{
                color: '#fff',
                fontSize: 'clamp(28px, 4vw, 38px)',
                lineHeight: 1.15,
              }}
            >
              {config.hostTitle}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleCopyShareLink}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              border: '1px solid rgba(219,39,119,0.35)',
              padding: '10px 18px',
              borderRadius: '999px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s',
            }}
          >
            {copiedLink ? (
              <>
                <Check size={15} color="#f472b6" />
                <span style={{ color: '#f472b6' }}>Booking Link Copied!</span>
              </>
            ) : (
              <>
                <Link2 size={15} color="#f472b6" />
                <span>Copy Shareable Link</span>
              </>
            )}
          </button>
        </div>

        {/* Main Card */}
        {bookingResult ? (
          /* ─── Request Submitted (Pending Approval) View ─── */
          <div
            style={{
              background: '#fff',
              borderRadius: '20px',
              padding: '48px 36px',
              maxWidth: '640px',
              margin: '0 auto',
              boxShadow: '0 30px 80px rgba(0,0,0,0.45)',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '50%',
                background: 'rgba(219,39,119,0.18)',
                color: '#be185d',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 20px',
              }}
            >
              <CheckCircle2 size={38} />
            </div>

            <span
              style={{
                display: 'inline-block',
                background: 'rgba(219,39,119,0.16)',
                color: '#be185d',
                padding: '6px 16px',
                borderRadius: '999px',
                fontSize: '11.5px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              Awaiting Confirmation
            </span>

            <h2
              className="sf"
              style={{
                fontSize: '28px',
                color: 'var(--n)',
                marginBottom: '10px',
              }}
            >
              Meeting Request Sent!
            </h2>
            <p
              style={{
                color: 'var(--m)',
                fontSize: '15px',
                maxWidth: '480px',
                margin: '0 auto 28px',
                lineHeight: 1.65,
              }}
            >
              Thank you,{' '}
              <strong style={{ color: 'var(--n)' }}>
                {bookingResult.meeting.name}
              </strong>
              . Your request has been sent for confirmation. Once approved, you
              will receive an email at{' '}
              <strong style={{ color: 'var(--n)' }}>
                {bookingResult.meeting.email}
              </strong>{' '}
              with the{' '}
              {bookingResult.meeting.meetingType === 'online'
                ? 'online meeting link'
                : 'meeting location'}
              .
            </p>

            {/* Summary Box */}
            <div
              style={{
                background: 'var(--s)',
                borderRadius: '14px',
                padding: '22px 24px',
                textAlign: 'left',
                borderLeft: '4px solid var(--g)',
                marginBottom: '28px',
              }}
            >
              <div style={{ marginBottom: '12px' }}>
                <div
                  style={{
                    fontSize: '11px',
                    color: 'var(--m)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                  }}
                >
                  Requested Date &amp; Time
                </div>
                <div
                  style={{
                    fontSize: '16px',
                    fontWeight: 700,
                    color: 'var(--n)',
                    marginTop: '2px',
                  }}
                >
                  {formatReadableDate(bookingResult.meeting.date)} &bull;{' '}
                  {formatTime12h(bookingResult.meeting.start)} –{' '}
                  {formatTime12h(bookingResult.meeting.end)} (
                  {formatDuration(
                    bookingResult.meeting.start,
                    bookingResult.meeting.end
                  )}
                  )
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '12px',
                  paddingTop: '12px',
                  borderTop: '1px solid var(--ln)',
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: '11px',
                      color: 'var(--m)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                    }}
                  >
                    Format
                  </div>
                  <div
                    style={{
                      fontSize: '14.5px',
                      fontWeight: 700,
                      color: 'var(--n)',
                    }}
                  >
                    {bookingResult.meeting.meetingType === 'online'
                      ? 'Online Meeting'
                      : 'In-Person Meeting'}
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      fontSize: '11px',
                      color: 'var(--m)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                    }}
                  >
                    Requester
                  </div>
                  <div
                    style={{
                      fontSize: '14.5px',
                      fontWeight: 600,
                      color: 'var(--n)',
                    }}
                  >
                    {bookingResult.meeting.name}
                  </div>
                </div>

                {bookingResult.meeting.organization && (
                  <div>
                    <div
                      style={{
                        fontSize: '11px',
                        color: 'var(--m)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                      }}
                    >
                      Organization
                    </div>
                    <div
                      style={{
                        fontSize: '14.5px',
                        fontWeight: 600,
                        color: 'var(--n)',
                      }}
                    >
                      {bookingResult.meeting.organization}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              className="bg2"
              onClick={() => {
                setBookingResult(null)
                setSelectedStart('')
                setSelectedEnd('')
                setName('')
                setOrganization('')
                setEmail('')
                setNotes('')
                fetchAvailability(selectedDate)
              }}
            >
              Submit Another Request
            </button>
          </div>
        ) : (
          /* ─── Booking Flow Grid ─── */
          <div
            style={{
              background: '#fff',
              borderRadius: '20px',
              overflow: 'hidden',
              boxShadow: '0 30px 90px rgba(0,0,0,0.45)',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            }}
          >
            {/* Column 1: Host Info + Calendar Picker */}
            <div
              style={{
                padding: '32px 28px',
                borderRight: '1px solid var(--ln)',
                background: 'var(--s)',
              }}
            >
              {/* Host Strip */}
              <div
                style={{
                  paddingBottom: '20px',
                  marginBottom: '20px',
                  borderBottom: '1px solid var(--ln)',
                }}
              >
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: 'var(--m)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    marginBottom: '4px',
                  }}
                >
                  Meeting With
                </div>
                <div
                  className="sf"
                  style={{
                    fontSize: '22px',
                    color: 'var(--n)',
                    marginBottom: '12px',
                  }}
                >
                  {config.hostName}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '12.5px',
                    color: 'var(--m)',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: '#fff',
                      padding: '5px 11px',
                      borderRadius: '999px',
                      border: '1px solid var(--ln)',
                      fontWeight: 600,
                      color: 'var(--n)',
                    }}
                  >
                    <Clock size={13} color="#db2777" />
                    Flexible Duration (30m – Hours)
                  </span>

                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: '#fff',
                      padding: '5px 11px',
                      borderRadius: '999px',
                      border: '1px solid var(--ln)',
                      fontWeight: 600,
                      color: 'var(--n)',
                    }}
                  >
                    <Video size={13} color="#0f766e" />
                    Online or In-Person
                  </span>
                </div>
              </div>

              {/* Step 1 Label */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '12px',
                }}
              >
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--n)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                  }}
                >
                  1. Select a Date
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Previous Month"
                    style={{
                      width: '30px',
                      height: '30px',
                      borderRadius: '8px',
                      border: '1px solid var(--ln)',
                      background: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 700,
                      color: 'var(--n)',
                      minWidth: '115px',
                      textAlign: 'center',
                    }}
                  >
                    {MONTHS[month]} {year}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Next Month"
                    style={{
                      width: '30px',
                      height: '30px',
                      borderRadius: '8px',
                      border: '1px solid var(--ln)',
                      background: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              {/* Calendar Grid (Current Month + Next Month) */}
              <div
                style={{
                  background: '#fff',
                  borderRadius: '14px',
                  padding: '15px',
                  border: '1px solid var(--ln)',
                }}
              >
                <div
                  style={{
                    fontSize: '12.5px',
                    fontWeight: 700,
                    color: 'var(--n)',
                    marginBottom: '8px',
                    textAlign: 'center',
                  }}
                >
                  {MONTHS[month]} {year}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, 1fr)',
                    textAlign: 'center',
                    marginBottom: '6px',
                  }}
                >
                  {DAYS_SHORT.map(d => (
                    <div
                      key={d}
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        color: d === 'Fri' ? '#ef4444' : 'var(--m)',
                        padding: '3px 0',
                      }}
                    >
                      {d}
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, 1fr)',
                    gap: '5px',
                  }}
                >
                  {calendarCells.map((cell, idx) => {
                    if (!cell) {
                      return <div key={`empty-${idx}`} />
                    }
                    const isSelected = cell.ymd === selectedDate
                    return (
                      <button
                        key={cell.ymd}
                        type="button"
                        disabled={cell.disabled}
                        title={cell.isBusyDay ? 'Busy / Unavailable' : cell.ymd}
                        onClick={() => setSelectedDate(cell.ymd)}
                        style={{
                          height: '35px',
                          borderRadius: '8px',
                          border: isSelected
                            ? '2px solid var(--n)'
                            : cell.isToday
                            ? '1px dashed #ef4444'
                            : '1px solid transparent',
                          background: isSelected
                            ? 'var(--n)'
                            : cell.isBusyDay
                            ? '#fef2f2'
                            : cell.disabled
                            ? 'transparent'
                            : 'var(--s)',
                          color: isSelected
                            ? 'var(--gl)'
                            : cell.isBusyDay
                            ? '#fca5a5'
                            : cell.disabled
                            ? '#cbd5e1'
                            : 'var(--n)',
                          fontWeight: isSelected || !cell.disabled ? 700 : 400,
                          fontSize: '12.5px',
                          textDecoration: cell.isBusyDay
                            ? 'line-through'
                            : 'none',
                          cursor: cell.disabled ? 'not-allowed' : 'pointer',
                          transition: 'all 0.15s',
                        }}
                      >
                        {cell.dayNum}
                      </button>
                    )
                  })}
                </div>

                {/* Next Month */}
                <div
                  style={{
                    marginTop: '14px',
                    paddingTop: '12px',
                    borderTop: '1px solid var(--ln)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '12.5px',
                      fontWeight: 700,
                      color: 'var(--n)',
                      marginBottom: '8px',
                      textAlign: 'center',
                    }}
                  >
                    {MONTHS[nextMonth]} {nextYear}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7, 1fr)',
                      gap: '5px',
                    }}
                  >
                    {nextMonthCells.map((cell, idx) => {
                      if (!cell) {
                        return <div key={`next-empty-${idx}`} />
                      }
                      const isSelected = cell.ymd === selectedDate
                      return (
                        <button
                          key={cell.ymd}
                          type="button"
                          disabled={cell.disabled}
                          title={
                            cell.isBusyDay ? 'Busy / Unavailable' : cell.ymd
                          }
                          onClick={() => setSelectedDate(cell.ymd)}
                          style={{
                            height: '35px',
                            borderRadius: '8px',
                            border: isSelected
                              ? '2px solid var(--n)'
                              : '1px solid transparent',
                            background: isSelected
                              ? 'var(--n)'
                              : cell.isBusyDay
                              ? '#fef2f2'
                              : cell.disabled
                              ? 'transparent'
                              : 'var(--s)',
                            color: isSelected
                              ? 'var(--gl)'
                              : cell.isBusyDay
                              ? '#fca5a5'
                              : cell.disabled
                              ? '#cbd5e1'
                              : 'var(--n)',
                            fontWeight:
                              isSelected || !cell.disabled ? 700 : 400,
                            fontSize: '12.5px',
                            textDecoration: cell.isBusyDay
                              ? 'line-through'
                              : 'none',
                            cursor: cell.disabled ? 'not-allowed' : 'pointer',
                            transition: 'all 0.15s',
                          }}
                        >
                          {cell.dayNum}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginTop: '12px',
                  fontSize: '11.5px',
                  color: 'var(--m)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>Today, Tomorrow &amp; Fridays: Busy</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      background: graphConnected ? '#16a34a' : '#db2777',
                    }}
                  />
                  {graphConnected ? 'Outlook Live Sync' : 'Calendar Ready'}
                </span>
              </div>
            </div>

            {/* Column 2: Start Time + Duration + Online/In-Person + Visitor Form */}
            <div style={{ padding: '32px 28px' }}>
              {/* Step 2: Start Time & Duration Picker */}
              <div style={{ marginBottom: '20px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '6px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--n)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    2. Choose Start Time &amp; Duration
                  </span>

                  <button
                    type="button"
                    onClick={() => fetchAvailability(selectedDate)}
                    title="Refresh Outlook availability"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--m)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '12px',
                    }}
                  >
                    <RefreshCw size={13} />
                    Refresh
                  </button>
                </div>

                <div
                  style={{
                    fontSize: '14px',
                    color: 'var(--m)',
                    marginBottom: '12px',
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
                  {formatReadableDate(selectedDate)}
                </div>

                {loadingSlots ? (
                  <div
                    style={{
                      padding: '28px 16px',
                      textAlign: 'center',
                      color: 'var(--m)',
                      fontSize: '14px',
                      background: 'var(--s)',
                      borderRadius: '12px',
                    }}
                  >
                    Checking real-time availability on Outlook calendar...
                  </div>
                ) : slots.length === 0 || availableCount === 0 ? (
                  <div
                    style={{
                      padding: '24px 16px',
                      textAlign: 'center',
                      color: '#dc2626',
                      fontSize: '14px',
                      background: '#fef2f2',
                      borderRadius: '12px',
                      fontWeight: 600,
                    }}
                  >
                    This day is marked as Busy. Please select another available date from the calendar.
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--m)',
                        marginBottom: '8px',
                      }}
                    >
                      Select Start Time:
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          'repeat(auto-fill, minmax(105px, 1fr))',
                        gap: '8px',
                        maxHeight: '175px',
                        overflowY: 'auto',
                        paddingRight: '4px',
                      }}
                    >
                      {slots.map(slot => {
                        const slotMins = timeToMins(slot.start)
                        const isStartPicked = selectedStart === slot.start
                        const isWithinRange =
                          selectedStart &&
                          selectedEnd &&
                          slotMins >= timeToMins(selectedStart) &&
                          slotMins < timeToMins(selectedEnd)
                        const isBusy = !slot.available

                        return (
                          <button
                            key={slot.start}
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSelectStart(slot.start)}
                            style={{
                              padding: '8px 6px',
                              borderRadius: '9px',
                              border: isStartPicked
                                ? '2px solid var(--n)'
                                : isWithinRange
                                ? '1.5px solid var(--g)'
                                : isBusy
                                ? '1px solid #e5e7eb'
                                : '1px solid var(--ln)',
                              background: isStartPicked
                                ? 'var(--n)'
                                : isWithinRange
                                ? 'rgba(219,39,119,0.18)'
                                : isBusy
                                ? '#f9fafb'
                                : '#fff',
                              color: isStartPicked
                                ? 'var(--gl)'
                                : isBusy
                                ? '#9ca3af'
                                : 'var(--n)',
                              fontWeight:
                                isStartPicked || isWithinRange ? 700 : 600,
                              fontSize: '12.5px',
                              cursor: isBusy ? 'not-allowed' : 'pointer',
                              textDecoration: isBusy ? 'line-through' : 'none',
                              transition: 'all 0.15s',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: '1px',
                            }}
                          >
                            <span>{formatTime12h(slot.start)}</span>
                            {isBusy && (
                              <span
                                style={{
                                  fontSize: '9.5px',
                                  textDecoration: 'none',
                                  color: '#ef4444',
                                  fontWeight: 600,
                                }}
                              >
                                {slot.reason === 'past'
                                  ? 'Passed'
                                  : slot.reason === 'pending'
                                  ? 'Requested'
                                  : 'Busy'}
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>

                    {/* End Time / Duration Selector */}
                    {selectedStart && validEndOptions.length > 0 && (
                      <div
                        style={{
                          marginTop: '12px',
                          background: 'var(--s)',
                          padding: '12px 14px',
                          borderRadius: '12px',
                          border: '1px solid var(--ln)',
                        }}
                      >
                        <label
                          htmlFor="end-time-select"
                          style={{
                            display: 'block',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            color: 'var(--n)',
                            marginBottom: '6px',
                          }}
                        >
                          <Clock
                            size={13}
                            style={{
                              display: 'inline',
                              verticalAlign: '-2px',
                              marginRight: '6px',
                              color: '#be185d',
                            }}
                          />
                          How long do you need? (End Time &amp; Duration)
                        </label>
                        <select
                          id="end-time-select"
                          value={selectedEnd}
                          onChange={e => setSelectedEnd(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '8px',
                            border: '1px solid var(--ln)',
                            background: '#fff',
                            fontWeight: 700,
                            fontSize: '13.5px',
                            color: 'var(--n)',
                            cursor: 'pointer',
                          }}
                        >
                          {validEndOptions.map(opt => (
                            <option key={opt.end} value={opt.end}>
                              {formatTime12h(selectedStart)} –{' '}
                              {formatTime12h(opt.end)} ({opt.durationLabel})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Step 3: Meeting Type (Online vs In-Person) + Visitor Details */}
              <form onSubmit={handleSubmit}>
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--n)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginBottom: '12px',
                    paddingTop: '16px',
                    borderTop: '1px solid var(--ln)',
                  }}
                >
                  3. Meeting Type &amp; Your Details
                </div>

                {errorMsg && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      color: '#dc2626',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      fontSize: '13.5px',
                      marginBottom: '14px',
                    }}
                  >
                    <AlertCircle size={16} style={{ flexShrink: 0 }} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Online vs In-Person Toggle */}
                <div style={{ marginBottom: '14px' }}>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--n)',
                      marginBottom: '8px',
                    }}
                  >
                    Preferred Meeting Format *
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
                      onClick={() => setMeetingType('in-person')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '11px 14px',
                        borderRadius: '10px',
                        border:
                          meetingType === 'in-person'
                            ? '2px solid var(--n)'
                            : '1px solid var(--ln)',
                        background:
                          meetingType === 'in-person' ? 'var(--n)' : '#fff',
                        color:
                          meetingType === 'in-person' ? 'var(--gl)' : 'var(--n)',
                        fontWeight: 700,
                        fontSize: '13.5px',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      <MapPin size={16} />
                      In-Person Meeting
                    </button>

                    <button
                      type="button"
                      onClick={() => setMeetingType('online')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '11px 14px',
                        borderRadius: '10px',
                        border:
                          meetingType === 'online'
                            ? '2px solid var(--n)'
                            : '1px solid var(--ln)',
                        background:
                          meetingType === 'online' ? 'var(--n)' : '#fff',
                        color:
                          meetingType === 'online' ? 'var(--gl)' : 'var(--n)',
                        fontWeight: 700,
                        fontSize: '13.5px',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      <Video size={16} />
                      Online Meeting
                    </button>
                  </div>
                  <div
                    style={{
                      fontSize: '11.5px',
                      color: 'var(--m)',
                      marginTop: '5px',
                    }}
                  >
                    {meetingType === 'online'
                      ? 'The online meeting link will be provided upon confirmation.'
                      : 'The exact meeting location/place will be stated upon confirmation.'}
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '14px',
                  }}
                >
                  <div className="input-group" style={{ marginBottom: '12px' }}>
                    <label htmlFor="guest-name">
                      <User
                        size={13}
                        style={{
                          display: 'inline',
                          verticalAlign: '-2px',
                          marginRight: '5px',
                        }}
                      />
                      Your Name *
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      required
                      placeholder="Full name"
                      value={name}
                      onChange={e => setName(e.target.value)}
                    />
                  </div>

                  <div className="input-group" style={{ marginBottom: '12px' }}>
                    <label htmlFor="guest-org">
                      <Building2
                        size={13}
                        style={{
                          display: 'inline',
                          verticalAlign: '-2px',
                          marginRight: '5px',
                        }}
                      />
                      Organization{' '}
                      <span style={{ fontWeight: 400, color: 'var(--m)' }}>
                        (If applicable)
                      </span>
                    </label>
                    <input
                      id="guest-org"
                      type="text"
                      placeholder="Company or organization"
                      value={organization}
                      onChange={e => setOrganization(e.target.value)}
                    />
                  </div>
                </div>

                <div className="input-group" style={{ marginBottom: '12px' }}>
                  <label htmlFor="guest-email">
                    <Mail
                      size={13}
                      style={{
                        display: 'inline',
                        verticalAlign: '-2px',
                        marginRight: '5px',
                      }}
                    />
                    Email Address *{' '}
                    <span style={{ fontWeight: 400, color: 'var(--m)' }}>
                      (to receive confirmation)
                    </span>
                  </label>
                  <input
                    id="guest-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </div>

                <div className="input-group" style={{ marginBottom: '18px' }}>
                  <label htmlFor="guest-notes">
                    <FileText
                      size={13}
                      style={{
                        display: 'inline',
                        verticalAlign: '-2px',
                        marginRight: '5px',
                      }}
                    />
                    Meeting Topic / Notes{' '}
                    <span style={{ fontWeight: 400, color: 'var(--m)' }}>
                      (Optional)
                    </span>
                  </label>
                  <input
                    id="guest-notes"
                    type="text"
                    placeholder="Brief note about the meeting topic"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  className="cta"
                  disabled={!selectedStart || !selectedEnd || submitting}
                  style={{
                    width: '100%',
                    padding: '14px 24px',
                    fontSize: '14px',
                    opacity:
                      !selectedStart || !selectedEnd || submitting ? 0.6 : 1,
                    cursor:
                      !selectedStart || !selectedEnd || submitting
                        ? 'not-allowed'
                        : 'pointer',
                  }}
                >
                  {submitting
                    ? 'Sending Meeting Request...'
                    : selectedStart && selectedEnd
                    ? `Request ${
                        meetingType === 'online' ? 'Online' : 'In-Person'
                      } Meeting • ${formatTime12h(
                        selectedStart
                      )} – ${formatTime12h(selectedEnd)} (${formatDuration(
                        selectedStart,
                        selectedEnd
                      )})`
                    : 'Select a Start Time Above to Continue'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
