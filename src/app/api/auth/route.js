import { NextResponse } from 'next/server'

export async function POST(request) {
  const { username, password } = await request.json()

  const expectedUsername = process.env.ADMIN_USERNAME || 'admin'
  const expectedPassword = process.env.ADMIN_PASSWORD || 'change-me-in-production'

  if (username === expectedUsername && password === expectedPassword) {
    const response = NextResponse.json({ success: true })
    // Simple cookie-based auth for demo purposes
    response.cookies.set('admin_session', 'authenticated', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/'
    })
    return response
  }

  return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 })
}

export async function DELETE() {
  const response = NextResponse.json({ success: true })
  response.cookies.delete('admin_session')
  return response
}
