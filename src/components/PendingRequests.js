'use client'

import { useState, useEffect } from 'react'

// ─── Toast Notification Component ────────────────────────────────────────────
function Toast({ message, type, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4500)
    return () => clearTimeout(t)
  }, [onClose])

  const colors = {
    success: { bg: '#16a34a', icon: '✅' },
    error:   { bg: '#dc2626', icon: '❌' },
    warning: { bg: '#be185d', icon: '⚠️' },
  }
  const { bg, icon } = colors[type] || colors.success

  return (
    <div style={{
      position: 'fixed', bottom: '28px', right: '28px', zIndex: 9999,
      background: bg, color: '#fff', padding: '14px 20px',
      borderRadius: '10px', boxShadow: '0 8px 32px rgba(0,0,0,0.22)',
      display: 'flex', alignItems: 'center', gap: '10px',
      maxWidth: '380px', fontSize: '14px', fontWeight: '500',
      animation: 'slideInToast 0.3s ease',
    }}>
      <span style={{ fontSize: '18px' }}>{icon}</span>
      <span style={{ flex: 1, lineHeight: '1.5' }}>{message}</span>
      <button
        onClick={onClose}
        style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff',
          borderRadius: '50%', width: '22px', height: '22px', cursor: 'pointer',
          fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
      >×</button>
    </div>
  )
}

// ─── Rejection Reason Modal ───────────────────────────────────────────────────
function RejectModal({ booking, onConfirm, onCancel, loading }) {
  const [reason, setReason] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!reason.trim()) return
    onConfirm(reason.trim())
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px', backdropFilter: 'blur(4px)',
    }}>
      <div style={{
        background: 'var(--s, #fff)', borderRadius: '14px',
        padding: '36px', maxWidth: '480px', width: '100%',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        border: '1px solid var(--ln, #e5e7eb)',
        animation: 'fadeInModal 0.2s ease',
      }}>
        {/* Modal Header */}
        <div style={{ marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
            <span style={{ fontSize: '22px' }}>❌</span>
            <h3 style={{ margin: 0, fontSize: '18px', color: 'var(--n, #111)', fontWeight: '700' }}>
              Reject Booking Request
            </h3>
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--m, #6b7280)' }}>
            This will reject <strong style={{ color: 'var(--n, #111)' }}>{booking?.customer || booking?.name}</strong>'s
            request for <strong style={{ color: 'var(--n, #111)' }}>{booking?.room}</strong> on {booking?.date}.
            A rejection email will be sent automatically.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <label style={{ display: 'block', fontSize: '13px', fontWeight: '600',
            color: 'var(--n, #111)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Reason for Rejection <span style={{ color: '#dc2626' }}>*</span>
          </label>
          <textarea
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder="e.g. The room is already reserved for another event on this date..."
            required
            rows={4}
            style={{
              width: '100%', boxSizing: 'border-box', resize: 'vertical',
              padding: '12px 14px', borderRadius: '8px', fontSize: '14px',
              border: '1.5px solid var(--ln, #d1d5db)', color: 'var(--n, #111)',
              background: 'var(--g, #f9fafb)', fontFamily: 'inherit', outline: 'none',
              lineHeight: '1.6',
            }}
            onFocus={e => (e.target.style.borderColor = '#db2777')}
            onBlur={e => (e.target.style.borderColor = 'var(--ln, #d1d5db)')}
            autoFocus
          />
          <p style={{ margin: '6px 0 0', fontSize: '12px', color: 'var(--m, #9ca3af)' }}>
            This reason will be included in the rejection email sent to the customer.
          </p>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '10px', marginTop: '24px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              style={{
                padding: '10px 20px', borderRadius: '8px', border: '1.5px solid var(--ln, #d1d5db)',
                background: 'transparent', color: 'var(--n, #111)', cursor: 'pointer',
                fontSize: '14px', fontWeight: '600',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !reason.trim()}
              style={{
                padding: '10px 24px', borderRadius: '8px', border: 'none',
                background: loading ? '#9ca3af' : '#dc2626', color: '#fff',
                cursor: loading || !reason.trim() ? 'not-allowed' : 'pointer',
                fontSize: '14px', fontWeight: '700', display: 'flex',
                alignItems: 'center', gap: '8px',
              }}
            >
              {loading ? (
                <>
                  <span style={{ display: 'inline-block', width: '14px', height: '14px',
                    border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff',
                    borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
                  Sending...
                </>
              ) : 'Reject & Send Email'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function PendingRequests() {
  const [requests, setRequests] = useState([])
  const [loadingId, setLoadingId] = useState(null)
  const [rejectModal, setRejectModal] = useState(null) // booking object or null
  const [toast, setToast] = useState(null) // { message, type }

  useEffect(() => {
    fetch('/api/bookings')
      .then(res => res.json())
      .then(data => setRequests(data.filter(req => req.status === 'pending')))
      .catch(() => showToast('Failed to load pending requests.', 'error'))
  }, [])

  const showToast = (message, type = 'success') => {
    setToast({ message, type })
  }

  // ── Accept Handler ──────────────────────────────────────────────────────────
  const handleAccept = async (booking) => {
    setLoadingId(booking.id)
    try {
      const res = await fetch('/api/bookings/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: booking.id }),
      })
      const data = await res.json()

      if (!res.ok) {
        showToast(data.error || 'Failed to accept request.', 'error')
        return
      }

      // Remove from pending list
      setRequests(prev => prev.filter(r => r.id !== booking.id))
      showToast(data.message || 'Request approved and email sent successfully.', 'success')
    } catch {
      showToast('Network error. Please try again.', 'error')
    } finally {
      setLoadingId(null)
    }
  }

  // ── Reject Handler (opens modal) ────────────────────────────────────────────
  const handleRejectClick = (booking) => {
    setRejectModal(booking)
  }

  // ── Reject Confirm (after modal submission) ─────────────────────────────────
  const handleRejectConfirm = async (rejectionReason) => {
    const booking = rejectModal
    setLoadingId(booking.id)

    try {
      const res = await fetch('/api/bookings/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: booking.id, rejectionReason }),
      })
      const data = await res.json()

      if (!res.ok) {
        showToast(data.error || 'Failed to reject request.', 'error')
        return
      }

      setRequests(prev => prev.filter(r => r.id !== booking.id))
      setRejectModal(null)
      showToast(data.message || 'Request rejected and notification email sent.', 'success')
    } catch {
      showToast('Network error. Please try again.', 'error')
    } finally {
      setLoadingId(null)
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <>
      {/* Inline keyframe styles */}
      <style>{`
        @keyframes slideInToast {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeInModal {
          from { opacity: 0; transform: scale(0.96); }
          to   { opacity: 1; transform: scale(1); }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        .action-btn { transition: opacity 0.15s, transform 0.15s; }
        .action-btn:hover:not(:disabled) { opacity: 0.88; transform: scale(1.04); }
        .action-btn:disabled { opacity: 0.5; cursor: not-allowed !important; }
      `}</style>

      {/* Toast */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Rejection Modal */}
      {rejectModal && (
        <RejectModal
          booking={rejectModal}
          loading={loadingId === rejectModal.id}
          onConfirm={handleRejectConfirm}
          onCancel={() => setRejectModal(null)}
        />
      )}

      {/* Pending Requests Table */}
      {requests.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px', background: 'var(--s)',
          borderRadius: '12px', border: '1px solid var(--ln)' }}>
          <p style={{ color: 'var(--m)' }}>No pending booking requests at this time.</p>
        </div>
      ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Room</th>
                <th>Date &amp; Time</th>
                <th>Details</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map(req => (
                <tr key={req.id}>
                  <td>
                    <div style={{ fontWeight: 'bold', color: 'var(--n)' }}>{req.customer || req.name}</div>
                    <div style={{ fontSize: '13px', color: 'var(--m)' }}>{req.email}</div>
                  </td>
                  <td style={{ fontWeight: 'bold' }}>{req.room}</td>
                  <td>
                    <div>{req.date}</div>
                    <div style={{ fontSize: '13px', color: 'var(--m)' }}>{req.start} - {req.end}</div>
                  </td>
                  <td>
                    <div>{req.purpose}</div>
                    <div style={{ fontSize: '13px', color: 'var(--m)' }}>{req.attendees} attendees</div>
                  </td>
                  <td>
                    <div className="flex gap-2">
                      <button
                        className="action-btn"
                        disabled={!!loadingId}
                        onClick={() => handleAccept(req)}
                        style={{ background: '#16a34a', color: '#fff', border: 0,
                          padding: '7px 14px', borderRadius: '6px', cursor: 'pointer',
                          fontWeight: 'bold', fontSize: '12px', display: 'flex',
                          alignItems: 'center', gap: '5px' }}
                      >
                        {loadingId === req.id ? (
                          <span style={{ display: 'inline-block', width: '12px', height: '12px',
                            border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff',
                            borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
                        ) : '✓'} Accept
                      </button>
                      <button
                        className="action-btn"
                        disabled={!!loadingId}
                        onClick={() => handleRejectClick(req)}
                        style={{ background: '#dc2626', color: '#fff', border: 0,
                          padding: '7px 14px', borderRadius: '6px', cursor: 'pointer',
                          fontWeight: 'bold', fontSize: '12px' }}
                      >
                        ✕ Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
