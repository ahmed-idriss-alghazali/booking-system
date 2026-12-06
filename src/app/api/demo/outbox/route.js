import { NextResponse } from 'next/server'
import { getOutbox, clearOutbox } from '@/lib/db'

const DEMO_MODE = process.env.DEMO_MODE === 'true'

// GET /api/demo/outbox — list captured demo emails
export async function GET() {
  if (!DEMO_MODE) {
    return NextResponse.json({ error: 'Demo mode is not enabled.' }, { status: 404 })
  }
  return NextResponse.json({ demoMode: true, outbox: getOutbox() })
}

// DELETE /api/demo/outbox — clear captured demo emails
export async function DELETE() {
  if (!DEMO_MODE) {
    return NextResponse.json({ error: 'Demo mode is not enabled.' }, { status: 404 })
  }
  clearOutbox()
  return NextResponse.json({ success: true, outbox: [] })
}
