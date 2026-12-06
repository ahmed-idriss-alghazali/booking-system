'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { BRAND } from '@/lib/branding'

export default function AppShell({ children }) {
  const pathname = usePathname()
  const isStandaloneMeet = pathname?.startsWith('/meet')
  const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'

  if (isStandaloneMeet) {
    return <>{children}</>
  }

  return (
    <>
      <nav className="nv">
        <div className="nvi">
          <div className="br">
            <span className="bn">{BRAND.shortName}</span>
          </div>
          <div className="nc">
            <div className="nl">
              <Link href="/" className="nLk act">
                Book a Room
              </Link>
              {isDemo && (
                <Link href="/demo" className="nLk" style={{ marginLeft: '20px' }}>
                  Demo
                </Link>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main id="main-content" style={{ minHeight: 'calc(100vh - 230px)' }}>
        {children}
      </main>

      <footer>
        <div className="fn">{BRAND.name}</div>
        <div className="fl"></div>
        <div className="ft">Classroom Reservation System</div>
        <div className="fc">
          © {new Date().getFullYear()} {BRAND.name}. All Rights Reserved.
        </div>
      </footer>
    </>
  )
}
