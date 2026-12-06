'use client'

import { useState } from 'react'
import BookingModal from '@/components/BookingModal'
import { BRAND } from '@/lib/branding'

const MOCK_ROOMS = [
  { id: '1', name: 'Classroom 1', capacity: 45, description: 'Large space perfect for standard workshops and seminars.' },
  { id: '2', name: 'Classroom 2', capacity: 45, description: 'Large space perfect for standard workshops and seminars.' },
  { id: '3', name: 'Computer Lab', capacity: 25, description: 'Equipped with individual workstations for technical training.' },
  { id: '4', name: 'Workshop Room', capacity: 25, description: 'Interactive space designed for practical workshops.' },
  { id: '5', name: 'Meeting Room', capacity: 8, description: 'Intimate space for small group discussions and focus sessions.' }
]

export default function Home() {
  const [selectedRoom, setSelectedRoom] = useState(null)

  return (
    <div className="hero" style={{ minHeight: '100vh' }}>
      <div className="wr">
        <div style={{ marginBottom: '60px', textAlign: 'center' }}>
          <div className="eb">Facility Reservations</div>
          <h1 className="st sf" style={{ color: '#fff' }}>{BRAND.name}</h1>
          <p className="ld" style={{ margin: '20px auto 0' }}>Select a classroom below to view real-time availability and submit a booking request.</p>
        </div>

        <div className="grid-3">
          {MOCK_ROOMS.map(room => (
            <div key={room.id} className="iC" onClick={() => setSelectedRoom(room)}>
              <h4 className="sf">{room.name}</h4>
              <p style={{ color: 'var(--m)', marginBottom: '16px', fontWeight: 'bold' }}>Capacity: {room.capacity} attendees</p>
              <p style={{ color: 'var(--ink)' }}>{room.description}</p>
              <div style={{ marginTop: '24px' }}>
                <button className="bg2" style={{ padding: '8px 16px', fontSize: '11.5px' }}>
                  CHECK AVAILABILITY →
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {selectedRoom && (
        <BookingModal room={selectedRoom} onClose={() => setSelectedRoom(null)} />
      )}
    </div>
  )
}
