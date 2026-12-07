'use client'

import { useState, useEffect } from 'react'

export default function AdminReports() {
  const [bookings, setBookings] = useState([])

  useEffect(() => {
    fetch('/api/bookings')
      .then(res => res.json())
      .then(data => setBookings(data))
  }, [])

  const accepted = bookings.filter(b => b.status === 'accepted')
  const pending = bookings.filter(b => b.status === 'pending')
  const rejected = bookings.filter(b => b.status === 'rejected')

  // Calculate room popularity
  const roomStats = accepted.reduce((acc, b) => {
    acc[b.room] = (acc[b.room] || 0) + 1
    return acc
  }, {})

  const mostPopularRoom = Object.entries(roomStats).sort((a, b) => b[1] - a[1])[0]

  return (
    <div>
      <div className="grid-3 mb-8" style={{ gap: '20px' }}>
        <div className="iC" style={{ padding: '24px' }}>
          <div className="eb" style={{ marginBottom: '8px' }}>Total Bookings</div>
          <h2 className="sf" style={{ fontSize: '32px', color: 'var(--n)' }}>{bookings.length}</h2>
          <p style={{ color: 'var(--m)', fontSize: '13px', marginTop: '8px' }}>All-time requests</p>
        </div>
        <div className="iC" style={{ padding: '24px' }}>
          <div className="eb" style={{ marginBottom: '8px', color: '#16a34a' }}>Accepted</div>
          <h2 className="sf" style={{ fontSize: '32px', color: '#16a34a' }}>{accepted.length}</h2>
          <p style={{ color: 'var(--m)', fontSize: '13px', marginTop: '8px' }}>{pending.length} pending, {rejected.length} rejected</p>
        </div>
        <div className="iC" style={{ padding: '24px' }}>
          <div className="eb" style={{ marginBottom: '8px', color: 'var(--g)' }}>Top Room</div>
          <h2 className="sf" style={{ fontSize: '24px', color: 'var(--n)', minHeight: '38px', display: 'flex', alignItems: 'center' }}>
            {mostPopularRoom ? mostPopularRoom[0] : 'N/A'}
          </h2>
          <p style={{ color: 'var(--m)', fontSize: '13px', marginTop: '8px' }}>
            {mostPopularRoom ? `${mostPopularRoom[1]} accepted bookings` : 'No bookings yet'}
          </p>
        </div>
      </div>

      <div className="table-container">
        <div style={{ padding: '20px', borderBottom: '1px solid var(--ln)', background: 'var(--s)' }}>
          <h3 className="sf" style={{ fontSize: '18px' }}>Booking History (Accepted)</h3>
        </div>
        {accepted.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--m)' }}>No accepted bookings to display.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Room</th>
                <th>Date & Time</th>
                <th>Attendees</th>
                <th>Purpose</th>
              </tr>
            </thead>
            <tbody>
              {accepted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(req => (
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
                  <td>{req.attendees}</td>
                  <td>{req.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
