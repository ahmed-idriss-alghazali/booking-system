'use client'

import { useState, useEffect } from 'react'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import dayGridPlugin from '@fullcalendar/daygrid'

// Since @fullcalendar/resource-timegrid is premium, we simulate a standard view 
// for the admin that shows all bookings colored by room.
export default function ResourceCalendar() {
  const [events, setEvents] = useState([])

  useEffect(() => {
    fetch('/api/bookings')
      .then(res => res.json())
      .then(data => {
        const calendarEvents = data
          .filter(req => req.status === 'accepted')
          .map(req => ({
             title: `${req.room} - ${req.purpose}`,
             start: `${req.date}T${req.start}:00`,
             end: `${req.date}T${req.end}:00`,
             backgroundColor: 'rgba(239,68,68,.15)',
             borderColor: '#dc2626',
             textColor: '#dc2626'
          }))
        setEvents(calendarEvents)
      })
  }, [])

  return (
    <div style={{ height: '700px', background: '#fff', padding: '24px', borderRadius: '12px', border: '1px solid var(--ln)' }}>
      <FullCalendar
        plugins={[timeGridPlugin, dayGridPlugin]}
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
        events={events}
        height="100%"
        eventContent={(arg) => (
          <div style={{ padding: '2px 4px', fontSize: '11px', lineHeight: 1.2 }}>
            <strong>{arg.timeText}</strong><br/>
            {arg.event.title}
          </div>
        )}
      />
    </div>
  )
}
