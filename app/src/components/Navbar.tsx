'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useLang } from '@/context/LangContext'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Language } from '@/types'
import { Settings, LayoutDashboard, LogOut, User, Plus, UserCircle, ShieldCheck, BookText, Palette, Image, Users, Clapperboard, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import NotificationBell from './NotificationBell'
import { useEffect, useState, useRef } from 'react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import { toast } from 'sonner'

const AC = '#2b7aff'

type FramelyBridge = { app?: { getVersion: () => Promise<string>; checkForUpdates: () => Promise<{ ok: boolean; error?: string }> } }

export default function Sidebar() {
  const { t, lang, setLang } = useLang()
  const pathname = usePathname()
  const router = useRouter()
  const [user, setUser] = useState<SupabaseUser | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [appVersion, setAppVersion] = useState<string | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => setUser(data.user))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, s) => setUser(s?.user ?? null))
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const bridge = (window as unknown as { framely?: FramelyBridge }).framely
    bridge?.app?.getVersion().then(setAppVersion).catch(() => {})
  }, [])

  async function handleCheckUpdates() {
    const bridge = (window as unknown as { framely?: FramelyBridge }).framely
    if (!bridge?.app) return
    setCheckingUpdate(true)
    await bridge.app.checkForUpdates()
    setCheckingUpdate(false)
    toast('Buscando actualizaciones — te avisamos si hay una nueva versión.')
  }

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const initials = user?.email?.slice(0, 2).toUpperCase() ?? '?'

  const isAdmin = user?.app_metadata?.role === 'admin'

  const navLinks = [
    { href: '/dashboard', icon: <LayoutDashboard className="w-4 h-4" />, label: t('inicio') },
    { href: '/editor', icon: <Clapperboard className="w-4 h-4" />, label: 'Editor' },
    { href: '/mis-prompts', icon: <BookText className="w-4 h-4" />, label: 'Mis prompts' },
    { href: '/mis-estilos', icon: <Palette className="w-4 h-4" />, label: 'Mis estilos' },
    { href: '/mis-miniaturas', icon: <Image className="w-4 h-4" />, label: 'Mis miniaturas' },
    { href: '/mis-personajes', icon: <Users className="w-4 h-4" />, label: 'Mis personajes' },
    { href: '/configuracion', icon: <Settings className="w-4 h-4" />, label: t('configuracion') },
    { href: '/perfil', icon: <UserCircle className="w-4 h-4" />, label: 'Mi perfil' },
    ...(isAdmin ? [{ href: '/admin', icon: <ShieldCheck className="w-4 h-4" />, label: 'Admin' }] : []),
  ]

  return (
    <aside className="fixed left-0 top-0 h-screen w-56 flex flex-col border-r z-40"
      style={{ background: '#08080e', borderColor: 'rgba(240,244,255,0.06)' }}>

      {/* Logo — also doubles as the window's drag handle (desktop build has no native title
          bar, see main.js's titleBarOverlay) */}
      <div className="p-5 border-b" style={{ borderColor: 'rgba(240,244,255,0.06)', WebkitAppRegion: 'drag' } as React.CSSProperties}>
        <Link href="/dashboard" className="flex items-center gap-2 w-fit" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/icon.png" alt="" className="w-8 h-8 flex-shrink-0" />
          <span className="font-bold text-sm tracking-tight" style={{ color: '#f0f4ff' }}>Framely Studio</span>
        </Link>
      </div>

      {/* New project CTA */}
      <div className="px-3 pt-4 pb-2">
        <Link href="/proyecto/nuevo"
          className="flex items-center gap-2 w-full px-3 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-90"
          style={{ background: AC, color: '#fff' }}>
          <Plus className="w-4 h-4" />
          Nuevo proyecto
        </Link>
      </div>

      {/* Nav links */}
      <nav className="flex-1 px-3 py-2 space-y-0.5">
        <p className="px-3 pt-2 pb-1 text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.2)' }}>
          Navegación
        </p>
        {navLinks.map(link => {
          const active = pathname === link.href || (link.href !== '/dashboard' && pathname.startsWith(link.href))
          return (
            <Link key={link.href} href={link.href}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all"
              style={{
                background: active ? 'rgba(43,122,255,0.12)' : 'transparent',
                color: active ? AC : 'rgba(240,244,255,0.45)',
              }}
              onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(240,244,255,0.04)' }}
              onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent' }}>
              <span style={{ color: active ? AC : 'rgba(240,244,255,0.3)' }}>{link.icon}</span>
              {link.label}
            </Link>
          )
        })}
      </nav>

      {/* Bottom section */}
      <div className="px-3 pb-4 space-y-3 border-t pt-4" style={{ borderColor: 'rgba(240,244,255,0.06)' }}>

        {/* Language */}
        <div className="px-1">
          <p className="px-2 pb-1 text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.2)' }}>Idioma</p>
          <Select value={lang} onValueChange={(v) => setLang(v as Language)}>
            <SelectTrigger className="w-full h-8 text-xs border-0 rounded-lg px-2"
              style={{ background: 'rgba(240,244,255,0.04)', color: 'rgba(240,244,255,0.5)' }}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="es">🇪🇸 Español</SelectItem>
              <SelectItem value="en">🇬🇧 English</SelectItem>
              <SelectItem value="pt">🇧🇷 Português</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* User */}
        {user && (
          <div className="relative" ref={menuRef}>
            <button onClick={() => setMenuOpen(!menuOpen)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all"
              style={{ background: menuOpen ? 'rgba(240,244,255,0.06)' : 'transparent' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(240,244,255,0.05)')}
              onMouseLeave={e => (e.currentTarget.style.background = menuOpen ? 'rgba(240,244,255,0.06)' : 'transparent')}>
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                style={{ background: AC, color: '#fff' }}>
                {initials}
              </div>
              <div className="min-w-0 text-left">
                <p className="text-xs font-medium truncate" style={{ color: '#f0f4ff' }}>{user.email?.split('@')[0]}</p>
                <p className="text-[10px] truncate" style={{ color: 'rgba(240,244,255,0.3)' }}>{user.email}</p>
              </div>
            </button>

            {menuOpen && (
              <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border shadow-2xl py-1"
                style={{ background: '#0f0f1a', borderColor: 'rgba(240,244,255,0.08)' }}>
                <Link href="/configuracion"
                  className="flex items-center gap-2.5 px-3 py-2 text-sm transition-colors"
                  style={{ color: 'rgba(240,244,255,0.55)' }}
                  onMouseEnter={e => (e.currentTarget.style.color = '#f0f4ff')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(240,244,255,0.55)')}
                  onClick={() => setMenuOpen(false)}>
                  <User className="w-3.5 h-3.5" /> Configuración
                </Link>
                <button onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors"
                  style={{ color: 'rgba(239,68,68,0.65)' }}
                  onMouseEnter={e => (e.currentTarget.style.color = '#ef4444')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(239,68,68,0.65)')}>
                  <LogOut className="w-3.5 h-3.5" /> Cerrar sesión
                </button>
              </div>
            )}
          </div>
        )}

        {/* App version + manual update check — only present inside the Electron desktop
            build (window.framely bridge), silently absent in a plain browser tab. */}
        {appVersion && (
          <div className="flex items-center justify-between px-2">
            <p className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>v{appVersion}</p>
            <div className="flex items-center gap-1">
              <NotificationBell />
              <button type="button" onClick={handleCheckUpdates} disabled={checkingUpdate}
                title="Buscar actualizaciones" className="p-1 rounded-lg hover:opacity-80 disabled:opacity-40"
                style={{ color: 'rgba(240,244,255,0.25)' }}>
                <RefreshCw className={`w-3 h-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
