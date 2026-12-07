'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { safeNextPath } from '@/lib/safeRedirect'

export default function AdminLogin() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const router = useRouter()

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      })
      
      if (res.ok) {
        // Return to the staff page that required login; anything else
        // (other origins, odd encodings) falls back to /admin.
        const next = new URLSearchParams(window.location.search).get('next')
        const target = safeNextPath(next, window.location.origin)
        router.push(target)
        router.refresh()
      } else if (res.status === 503) {
        setError('Admin login is not configured on this server (SESSION_SECRET / ADMIN_PASSWORD).')
      } else {
        setError('Invalid username or password')
      }
    } catch (err) {
      setError('An error occurred. Please try again.')
    }
  }

  return (
    <div className="hero" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="modal-content" style={{ maxWidth: '460px', width: '100%' }}>
        <div className="modal-header">
          <div className="eb" style={{ color: 'var(--g)', marginBottom: '8px' }}>Restricted Access</div>
          <h3 className="sf" style={{ fontSize: '28px', margin: 0 }}>Admin Login</h3>
        </div>
        <div className="modal-body">
          {error && <div style={{ color: '#dc2626', marginBottom: '16px', fontWeight: 'bold' }}>{error}</div>}
          <form onSubmit={handleLogin} className="flex-col gap-4">
            <div className="input-group">
              <label>Username</label>
              <input 
                type="text" 
                required 
                value={username} 
                onChange={e => setUsername(e.target.value)} 
                placeholder="admin" 
              />
            </div>
            <div className="input-group">
              <label>Password</label>
              <input 
                type="password" 
                required 
                value={password} 
                onChange={e => setPassword(e.target.value)} 
                placeholder="••••••••" 
              />
            </div>
            <button type="submit" className="cta mt-4" style={{ width: '100%', padding: '14px' }}>
              Secure Login
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
