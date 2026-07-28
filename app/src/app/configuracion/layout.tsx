'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Key, FileText, FolderOutput } from 'lucide-react'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'

const SUB_NAV = [
  { href: '/configuracion/apis', icon: <Key className="w-3.5 h-3.5" />, label: 'API Keys' },
  { href: '/configuracion/prompts', icon: <FileText className="w-3.5 h-3.5" />, label: 'Prompts' },
  { href: '/configuracion/exportacion', icon: <FolderOutput className="w-3.5 h-3.5" />, label: 'Exportación' },
]

export default function ConfigLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-4xl mx-auto px-6 pt-10 pb-4">

        {/* Header */}
        <div className="mb-8">
          <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-2" style={{ color: AC }}>— Ajustes —</p>
          <h1 className="font-black text-4xl tracking-tighter" style={{ lineHeight: 0.9 }}>Configuración</h1>
        </div>

        {/* Sub-nav */}
        <div className="flex gap-1 border-b pb-0" style={{ borderColor: BORDER }}>
          {SUB_NAV.map(item => {
            const active = pathname === item.href
            return (
              <Link key={item.href} href={item.href}
                className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t-xl transition-all relative"
                style={{
                  color: active ? TXT : MUTED,
                  background: active ? 'rgba(240,244,255,0.04)' : 'transparent',
                  borderBottom: active ? `2px solid ${AC}` : '2px solid transparent',
                  marginBottom: active ? '-1px' : '0',
                }}>
                <span style={{ color: active ? AC : 'rgba(240,244,255,0.25)' }}>{item.icon}</span>
                {item.label}
              </Link>
            )
          })}
        </div>
      </div>

      {/* Content */}
      <div className="max-w-4xl mx-auto px-6 py-8">
        {children}
      </div>
    </div>
  )
}
