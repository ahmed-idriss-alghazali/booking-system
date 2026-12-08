'use client'

import { useState } from 'react'
import PendingRequests from '@/components/PendingRequests'
import ResourceCalendar from '@/components/ResourceCalendar'
import AdminReports from '@/components/AdminReports'

export default function AdminDashboard() {
  const [view, setView] = useState('pending') // 'pending' or 'calendar'

  const handleLogout = async () => {
    await fetch('/api/auth', { method: 'DELETE' })
    window.location.href = '/'
  }

  return (
    <div className="wr" style={{ padding: '40px 28px' }}>
      <div className="flex justify-between items-center mb-8">
        <div>
          <div className="eb" style={{ color: 'var(--g)' }}>Control Panel</div>
          <h1 className="sf" style={{ fontSize: '36px', color: 'var(--n)' }}>Receptionist Dashboard</h1>
        </div>
        <button className="bg2" style={{ background: 'transparent', color: 'var(--n)', border: '1px solid var(--ln)' }} onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div className="flex gap-4 mb-8">
        <button 
          onClick={() => setView('pending')}
          className="cta"
          style={{ background: view === 'pending' ? 'var(--n)' : 'var(--s)', color: view === 'pending' ? 'var(--gl)' : 'var(--n)', padding: '12px 24px' }}>
          Pending Requests
        </button>
        <button 
          onClick={() => setView('calendar')}
          className="cta"
          style={{ background: view === 'calendar' ? 'var(--n)' : 'var(--s)', color: view === 'calendar' ? 'var(--gl)' : 'var(--n)', padding: '12px 24px' }}>
          Room Calendar
        </button>
        <button 
          onClick={() => setView('report')}
          className="cta"
          style={{ background: view === 'report' ? 'var(--n)' : 'var(--s)', color: view === 'report' ? 'var(--gl)' : 'var(--n)', padding: '12px 24px' }}>
          Reports
        </button>
      </div>

      <div>
        {view === 'pending' && (
          <div className="fade-in">
            <h3 className="sf mb-4" style={{ fontSize: '24px' }}>Action Required</h3>
            <PendingRequests />
          </div>
        )}

        {view === 'calendar' && (
          <div className="fade-in">
            <h3 className="sf mb-4" style={{ fontSize: '24px' }}>Schedule Overview</h3>
            <ResourceCalendar />
          </div>
        )}

        {view === 'report' && (
          <div className="fade-in">
            <h3 className="sf mb-4" style={{ fontSize: '24px' }}>Analytics & History</h3>
            <AdminReports />
          </div>
        )}
      </div>
    </div>
  )
}
