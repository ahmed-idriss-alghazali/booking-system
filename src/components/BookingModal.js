'use client'

import { useState, useEffect } from 'react'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'

export default function BookingModal({ room, onClose }) {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    purpose: '',
    attendees: ''
  })
  
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [step, setStep] = useState(1) // 1: Calendar, 2: Form, 3: Success
  const [events, setEvents] = useState([])

  useEffect(() => {
    fetch('/api/bookings')
      .then(res => res.json())
      .then(data => {
        const roomBookings = data
          .filter(req => req.status === 'accepted' && req.room === room.name)
          .map(req => ({
            title: 'Booked',
            start: `${req.date}T${req.start}:00`,
            end: `${req.date}T${req.end}:00`,
            backgroundColor: 'rgba(239,68,68,.15)',
            borderColor: '#dc2626',
            textColor: '#dc2626'
          }))
        setEvents(roomBookings)
      })
  }, [room.name])

  const handleDateSelect = (selectInfo) => {
    const calendarApi = selectInfo.view.calendar
    
    // If user clicks a day in month view, zoom into that specific day's timeline
    if (selectInfo.view.type === 'dayGridMonth') {
      calendarApi.unselect()
      calendarApi.changeView('timeGridDay', selectInfo.startStr)
      return
    }

    // Otherwise, they selected a specific time range in week or day view
    setSelectedSlot({
      start: selectInfo.startStr,
      end: selectInfo.endStr,
      date: selectInfo.startStr.split('T')[0]
    })
    setStep(2)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    
    const payload = {
      customer: formData.name,
      email: formData.email,
      phone: formData.phone,
      purpose: formData.purpose,
      attendees: parseInt(formData.attendees, 10),
      room: room.name,
      date: selectedSlot.date,
      start: selectedSlot.start.split('T')[1].substring(0, 5),
      end: selectedSlot.end.split('T')[1].substring(0, 5)
    }

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      
      if (res.ok) {
        setStep(3)
      } else {
        const err = await res.json()
        alert(err.error || 'Failed to book slot.')
      }
    } catch (error) {
      alert('Network error. Please try again.')
    }
  }

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) onClose()
  }

  return (
    <div className="modal-overlay" onClick={handleOverlayClick}>
      <div className="modal-content">
        <div className="modal-header flex justify-between items-center">
          <div>
            <div className="eb" style={{ color: 'var(--g)', marginBottom: '8px' }}>Book Room</div>
            <h3 className="sf" style={{ fontSize: '24px', margin: 0 }}>{room.name}</h3>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 0, color: '#fff', fontSize: '24px', cursor: 'pointer' }}>×</button>
        </div>

        <div className="modal-body">
          {step === 1 && (
            <div>
              <p className="mb-4" style={{ color: 'var(--m)' }}>Select an available time slot on the calendar below.</p>
              <div style={{ height: '500px', fontSize: '13px' }}>
                <FullCalendar
                  plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
                  initialView="timeGridWeek"
                  headerToolbar={{
                    left: 'prev,next today',
                    center: 'title',
                    right: 'dayGridMonth,timeGridWeek,timeGridDay'
                  }}
                  slotMinTime="09:00:00"
                  slotMaxTime="17:00:00"
                  hiddenDays={[5]} // Hide Friday (0=Sunday, 5=Friday)
                  businessHours={{
                    daysOfWeek: [0, 1, 2, 3, 4, 6], // Sunday - Thursday, Saturday
                    startTime: '09:00',
                    endTime: '17:00',
                  }}
                  allDaySlot={false}
                  selectable={true}
                  selectMirror={true}
                  unselectAuto={true}
                  select={handleDateSelect}
                  events={events}
                  height="100%"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={handleSubmit}>
              <div className="mb-4" style={{ padding: '16px', background: 'var(--s)', borderRadius: '8px' }}>
                <p style={{ fontWeight: 'bold', color: 'var(--n)' }}>Selected Time:</p>
                <p style={{ color: 'var(--m)', fontSize: '14px' }}>
                  {new Date(selectedSlot.start).toLocaleString()} - {new Date(selectedSlot.end).toLocaleTimeString()}
                </p>
                <button type="button" onClick={() => setStep(1)} style={{ background: 'none', border: 0, color: 'var(--n)', textDecoration: 'underline', cursor: 'pointer', fontSize: '12.5px', marginTop: '8px' }}>
                  Change Time
                </button>
              </div>

              <div className="flex gap-4">
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Full Name</label>
                  <input required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} placeholder="Jane Doe" />
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Email Address</label>
                  <input type="email" required value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} placeholder="jane@example.com" />
                </div>
              </div>

              <div className="flex gap-4">
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Phone Number</label>
                  <input required value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} placeholder="+000 555 0100" />
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Number of Attendees</label>
                  <input type="number" required min="1" max={room.capacity} value={formData.attendees} onChange={e => setFormData({...formData, attendees: e.target.value})} placeholder={`Max ${room.capacity}`} />
                </div>
              </div>

              <div className="input-group">
                <label>Purpose of Booking</label>
                <textarea required rows="3" value={formData.purpose} onChange={e => setFormData({...formData, purpose: e.target.value})} placeholder="e.g. Leadership Workshop" />
              </div>

              <div className="flex justify-between items-center mt-4">
                <button type="button" onClick={() => setStep(1)} className="bg2" style={{ background: 'var(--s)', color: 'var(--n)' }}>Back</button>
                <button type="submit" className="cta">Submit Request</button>
              </div>
            </form>
          )}

          {step === 3 && (
            <div style={{ textAlign: 'center', padding: '40px 20px' }}>
              <div style={{ width: '60px', height: '60px', background: 'rgba(34,197,94,.15)', color: '#16a34a', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '30px', margin: '0 auto 20px' }}>✓</div>
              <h3 className="sf" style={{ fontSize: '28px', color: 'var(--n)', marginBottom: '16px' }}>Request Submitted!</h3>
              <p style={{ color: 'var(--m)', fontSize: '15px', maxWidth: '400px', margin: '0 auto 30px' }}>
                Your booking request for {room.name} has been sent to the receptionist for review. You will receive an email confirmation once it is accepted.
              </p>
              <button onClick={onClose} className="bg2">Return to Rooms</button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
