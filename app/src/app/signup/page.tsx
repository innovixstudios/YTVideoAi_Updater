'use client'
import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

export default function SignupPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) { toast.error('La contraseña debe tener al menos 8 caracteres'); return }
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    setLoading(false)
    if (error) { toast.error(error.message); return }
    setDone(true)
  }

  async function handleGoogle() {
    const supabase = createClient()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-8" style={{ background: '#06060a' }}>

      {/* Film grain */}
      <svg className="pointer-events-none fixed inset-0 z-[100] w-full h-full" style={{ opacity: 0.04, mixBlendMode: 'overlay' }} xmlns="http://www.w3.org/2000/svg">
        <filter id="grain-signup">
          <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="4" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain-signup)" />
      </svg>

      <div className="w-full max-w-sm space-y-8 relative z-10">

        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/icon.png" alt="" className="w-8 h-8" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/wordmark.png" alt="Framely Studio" className="h-5 w-auto" />
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="text-xs font-mono tracking-widest uppercase" style={{ color: '#2b7aff' }}>── ENVIADO ──</p>
            <h1 className="font-black text-3xl tracking-tight" style={{ color: '#f0f4ff' }}>Revisa tu correo</h1>
            <p className="text-sm leading-relaxed" style={{ color: 'rgba(240,244,255,0.4)' }}>
              Enviamos un enlace de confirmación a <strong style={{ color: '#f0f4ff' }}>{email}</strong>. Haz clic para activar tu cuenta.
            </p>
            <Link href="/login"
              className="block text-center py-3 font-semibold text-sm border transition-all"
              style={{ borderColor: 'rgba(240,244,255,0.12)', color: 'rgba(240,244,255,0.6)' }}>
              Volver al login
            </Link>
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs font-mono tracking-widest uppercase mb-3" style={{ color: '#2b7aff' }}>── REGISTRO ──</p>
              <h1 className="font-black text-3xl tracking-tight" style={{ color: '#f0f4ff' }}>Crear cuenta</h1>
              <p className="text-sm mt-2" style={{ color: 'rgba(240,244,255,0.4)' }}>1 día gratis, sin tarjeta</p>
            </div>

            <form onSubmit={handleSignup} className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.4)' }}>Correo</label>
                <input
                  type="email"
                  placeholder="correo@ejemplo.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required autoFocus
                  className="w-full h-12 px-4 rounded-none border-b outline-none text-sm transition-colors bg-transparent"
                  style={{ borderColor: 'rgba(240,244,255,0.12)', color: '#f0f4ff', colorScheme: 'dark' }}
                  onFocus={e => (e.currentTarget.style.borderColor = '#2b7aff')}
                  onBlur={e => (e.currentTarget.style.borderColor = 'rgba(240,244,255,0.12)')}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.4)' }}>Contraseña</label>
                <input
                  type="password"
                  placeholder="Mínimo 8 caracteres"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  className="w-full h-12 px-4 rounded-none border-b outline-none text-sm transition-colors bg-transparent"
                  style={{ borderColor: 'rgba(240,244,255,0.12)', color: '#f0f4ff', colorScheme: 'dark' }}
                  onFocus={e => (e.currentTarget.style.borderColor = '#2b7aff')}
                  onBlur={e => (e.currentTarget.style.borderColor = 'rgba(240,244,255,0.12)')}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 font-bold text-base transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60 flex items-center justify-center"
                style={{ background: '#2b7aff', color: '#06060a' }}
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Crear cuenta →'}
              </button>
            </form>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-px" style={{ background: 'rgba(240,244,255,0.08)' }} />
              <span className="text-xs font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>o</span>
              <div className="flex-1 h-px" style={{ background: 'rgba(240,244,255,0.08)' }} />
            </div>

            <button
              onClick={handleGoogle}
              className="w-full h-12 border font-medium text-sm transition-all flex items-center justify-center gap-3 active:scale-[0.98]"
              style={{ borderColor: 'rgba(240,244,255,0.1)', color: 'rgba(240,244,255,0.6)', background: 'transparent' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(240,244,255,0.25)'; e.currentTarget.style.color = '#f0f4ff' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(240,244,255,0.1)'; e.currentTarget.style.color = 'rgba(240,244,255,0.6)' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66 2.84z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              Continuar con Google
            </button>

            <p className="text-sm text-center" style={{ color: 'rgba(240,244,255,0.3)' }}>
              ¿Ya tienes cuenta?{' '}
              <Link href="/login" style={{ color: '#2b7aff' }} className="font-medium hover:opacity-80 transition-opacity">
                Inicia sesión
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  )
}
