'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'

export default function DemoControlRoom() {
  const [outbox, setOutbox] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState(null)

  const loadOutbox = useCallback(async () => {
    try {
      const res = await fetch('/api/demo/outbox', { cache: 'no-store' })
      if (!res.ok) {
        setBanner({
          type: 'error',
          text: 'Demo mode is not enabled. Set DEMO_MODE=true in your environment.',
        })
        setOutbox([])
        return
      }
      const data = await res.json()
      setOutbox(data.outbox || [])
    } catch {
      setBanner({ type: 'error', text: 'Could not load the demo outbox.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOutbox()
  }, [loadOutbox])

  const triggerDigest = async () => {
    setBusy(true)
    setBanner(null)
    try {
      const res = await fetch('/api/meet/daily-digest', { method: 'POST' })
      const data = await res.json()
      if (res.status === 401) {
        throw new Error('Staff only: log in at /admin/login first, then try again.')
      }
      if (!res.ok) throw new Error(data.error || 'Failed to generate digest.')
      setBanner({ type: 'success', text: 'Daily schedule digest generated. See it below.' })
      await loadOutbox()
    } catch (err) {
      setBanner({ type: 'error', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const clearOutbox = async () => {
    setBusy(true)
    setBanner(null)
    try {
      await fetch('/api/demo/outbox', { method: 'DELETE' })
      setOutbox([])
      setBanner({ type: 'success', text: 'Outbox cleared.' })
    } catch {
      setBanner({ type: 'error', text: 'Could not clear the outbox.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wr" style={{ padding: '40px 28px', maxWidth: '1100px' }}>
      <div className="eb" style={{ color: 'var(--g)' }}>Demo Mode</div>
      <h1 className="sf" style={{ fontSize: '36px', color: 'var(--n)', marginBottom: '10px' }}>
        Demo Control Room
      </h1>
      <p style={{ color: 'var(--m)', maxWidth: '720px', marginBottom: '28px' }}>
        This demo runs entirely without Microsoft credentials. Emails are captured here
        instead of being sent, and calendar events are simulated. Try booking a room or a
        meeting, then come back to watch the messages appear.
      </p>

      <div className="flex gap-4 mb-8" style={{ flexWrap: 'wrap' }}>
        <Link href="/" className="cta" style={{ padding: '12px 24px', textDecoration: 'none' }}>
          Book a Room
        </Link>
        <Link href="/meet" className="cta" style={{ padding: '12px 24px', textDecoration: 'none' }}>
          Schedule a Meeting
        </Link>
        <Link href="/meet/manage" className="cta" style={{ padding: '12px 24px', textDecoration: 'none' }}>
          Assistant Portal
        </Link>
        <Link href="/admin/login" className="cta" style={{ padding: '12px 24px', textDecoration: 'none' }}>
          Receptionist Login
        </Link>
      </div>

      {banner && (
        <div
          style={{
            marginBottom: '20px',
            padding: '12px 16px',
            borderRadius: '8px',
            fontSize: '14px',
            fontWeight: 600,
            background: banner.type === 'success' ? '#dcfce7' : '#fee2e2',
            color: banner.type === 'success' ? '#15803d' : '#b91c1c',
          }}
        >
          {banner.text}
        </div>
      )}

      <div className="flex justify-between items-center mb-4" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 className="sf" style={{ fontSize: '22px', color: 'var(--n)' }}>Simulated Outbox</h2>
          <div style={{ color: 'var(--m)', fontSize: '13px' }}>
            {outbox.length} captured message{outbox.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="flex gap-3" style={{ flexWrap: 'wrap' }}>
          <button
            className="bg2"
            onClick={triggerDigest}
            disabled={busy}
            style={{ padding: '10px 18px', border: '1px solid var(--ln)', fontSize: '13px' }}
          >
            Generate Daily Digest
          </button>
          <button
            className="bg2"
            onClick={clearOutbox}
            disabled={busy}
            style={{ padding: '10px 18px', border: '1px solid var(--ln)', fontSize: '13px' }}
          >
            Clear Outbox
          </button>
        </div>
      </div>

      {loading ? (
        <p style={{ color: 'var(--m)' }}>Loading…</p>
      ) : outbox.length === 0 ? (
        <div className="iC" style={{ padding: '28px', color: 'var(--m)' }}>
          No emails captured yet. Submit a booking or a meeting request to see the messages here.
        </div>
      ) : (
        <div className="flex-col gap-4">
          {outbox.map(item => (
            <details
              key={item.id}
              className="iC"
              style={{ padding: '18px 20px' }}
            >
              <summary style={{ cursor: 'pointer', listStyle: 'none' }}>
                <div style={{ fontWeight: 700, color: 'var(--n)' }}>{item.subject}</div>
                <div style={{ color: 'var(--m)', fontSize: '12.5px', marginTop: '4px' }}>
                  To: {item.to} &nbsp;·&nbsp; {item.kind} &nbsp;·&nbsp;{' '}
                  {new Date(item.created_at).toLocaleString()}
                </div>
              </summary>
              <div style={{ marginTop: '14px', borderTop: '1px solid var(--ln)', paddingTop: '14px' }}>
                <iframe
                  title={`Email preview ${item.id}`}
                  srcDoc={item.html}
                  sandbox=""
                  style={{ width: '100%', height: '460px', border: '1px solid var(--ln)', borderRadius: '8px', background: '#fff' }}
                />
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  )
}
