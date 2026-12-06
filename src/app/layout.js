import './globals.css'
import AppShell from '@/components/AppShell'

export const metadata = {
  title: 'Schedule a Meeting',
  description: 'Online scheduling and reservation portal.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  )
}
