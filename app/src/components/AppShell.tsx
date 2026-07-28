'use client'
import { usePathname } from 'next/navigation'
import Sidebar from './Navbar'
import AsistenteBubble from './AsistenteBubble'
import DeviceGate from './DeviceGate'

const NO_SHELL_PATHS = ['/', '/login', '/signup', '/pending', '/masivo']

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isNoShell = NO_SHELL_PATHS.includes(pathname)

  if (isNoShell) return <>{children}</>

  return (
    <DeviceGate>
      <div className="flex min-h-screen" style={{ background: '#06060a' }}>
        <Sidebar />
        <main className="flex-1 ml-56 min-h-screen overflow-y-auto">
          {children}
        </main>
        <AsistenteBubble />
      </div>
    </DeviceGate>
  )
}
