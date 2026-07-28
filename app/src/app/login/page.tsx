'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { Loader2, Sparkles, Mic, ImageIcon, Video } from 'lucide-react'

const AC = '#2b7aff'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error) { toast.error(error.message); return }
    router.push('/dashboard')
    router.refresh()
  }

  async function handleGoogle() {
    setGoogleLoading(true)
    const supabase = createClient()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
  }

  return (
    <div className="min-h-screen flex" style={{ background: '#06060a' }}>

      {/* Grain */}
      <svg className="pointer-events-none fixed inset-0 z-[100] w-full h-full" style={{ opacity: 0.04, mixBlendMode: 'overlay' }} xmlns="http://www.w3.org/2000/svg">
        <filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="4" stitchTiles="stitch" /></filter>
        <rect width="100%" height="100%" filter="url(#g)" />
      </svg>

      {/* Left panel */}
      <div className="hidden md:flex w-1/2 relative overflow-hidden flex-col justify-between p-12 border-r"
        style={{ borderColor: 'rgba(43,122,255,0.1)' }}>

        <div className="absolute pointer-events-none" style={{ width: 500, height: 500, borderRadius: '50%', background: 'radial-gradient(circle, rgba(43,122,255,0.08) 0%, transparent 70%)', top: -100, left: -100 }} />
        <div className="absolute inset-0 opacity-[0.025]" style={{ backgroundImage: 'linear-gradient(rgba(43,122,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(43,122,255,1) 1px, transparent 1px)', backgroundSize: '60px 60px' }} />

        <div className="relative z-10 flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/icon.png" alt="" className="w-9 h-9" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/wordmark.png" alt="Framely Studio" className="h-6 w-auto" />
        </div>

        <div className="relative z-10 space-y-6">
          <span className="text-xs font-mono tracking-[0.2em] uppercase" style={{ color: AC }}>— Scene 01 —</span>
          <h1 className="font-black leading-[0.9] tracking-tighter" style={{ fontSize: 'clamp(2.5rem,5vw,4rem)', color: '#f0f4ff' }}>
            Tu idea.<br /><span style={{ color: AC }}>En video.</span><br />Ahora.
          </h1>
          <p className="text-base leading-relaxed max-w-xs" style={{ color: 'rgba(240,244,255,0.4)' }}>
            Tú pones la idea. Framely genera el guión, la voz, la guía visual y exporta el video listo para YouTube.
          </p>
          <div className="flex flex-col gap-3 pt-2">
            {[
              { icon: <Sparkles className="w-3.5 h-3.5" />, label: 'Guión profesional con IA' },
              { icon: <Mic className="w-3.5 h-3.5" />, label: 'Narración con voz natural' },
              { icon: <ImageIcon className="w-3.5 h-3.5" />, label: 'Guía visual por planos' },
              { icon: <Video className="w-3.5 h-3.5" />, label: 'Video exportado en HD' },
            ].map((s, i) => (
              <div key={i} className="flex items-center gap-3 text-sm" style={{ color: 'rgba(240,244,255,0.5)' }}>
                <div className="w-6 h-6 rounded flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}>{s.icon}</div>
                {s.label}
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-3 text-xs font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>
          <span>1 día gratis</span><span>·</span><span>Tus API keys</span><span>·</span><span>Sin sorpresas</span>
        </div>
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-10">
        <div className="w-full max-w-md space-y-8">

          <div className="md:hidden flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/icon.png" alt="" className="w-8 h-8" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/wordmark.png" alt="Framely Studio" className="h-5 w-auto" />
          </div>

          <div>
            <p className="text-xs font-mono tracking-widest uppercase mb-3" style={{ color: AC }}>— Acceso —</p>
            <h2 className="font-black text-3xl tracking-tight" style={{ color: '#f0f4ff' }}>Iniciar sesión</h2>
            <p className="text-sm mt-2" style={{ color: 'rgba(240,244,255,0.4)' }}>Bienvenido de nuevo</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-1.5">
              <label className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.35)' }}>Correo</label>
              <input type="email" placeholder="correo@ejemplo.com" value={email} onChange={e => setEmail(e.target.value)} required autoFocus
                className="w-full h-12 px-0 border-b outline-none text-sm transition-colors bg-transparent"
                style={{ borderColor: 'rgba(240,244,255,0.1)', color: '#f0f4ff', colorScheme: 'dark' }}
                onFocus={e => (e.currentTarget.style.borderColor = AC)}
                onBlur={e => (e.currentTarget.style.borderColor = 'rgba(240,244,255,0.1)')} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.35)' }}>Contraseña</label>
              <input type="password" placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} required
                className="w-full h-12 px-0 border-b outline-none text-sm transition-colors bg-transparent"
                style={{ borderColor: 'rgba(240,244,255,0.1)', color: '#f0f4ff', colorScheme: 'dark' }}
                onFocus={e => (e.currentTarget.style.borderColor = AC)}
                onBlur={e => (e.currentTarget.style.borderColor = 'rgba(240,244,255,0.1)')} />
            </div>
            <button type="submit" disabled={loading}
              className="w-full h-12 font-bold text-base rounded-xl transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2"
              style={{ background: AC, color: '#fff', boxShadow: '0 0 30px rgba(43,122,255,0.3)' }}>
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Entrar →'}
            </button>
          </form>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px" style={{ background: 'rgba(240,244,255,0.06)' }} />
            <span className="text-xs font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>o</span>
            <div className="flex-1 h-px" style={{ background: 'rgba(240,244,255,0.06)' }} />
          </div>

          <button onClick={handleGoogle} disabled={googleLoading}
            className="w-full h-12 border rounded-xl font-medium text-sm transition-all flex items-center justify-center gap-3"
            style={{ borderColor: 'rgba(240,244,255,0.08)', color: 'rgba(240,244,255,0.5)', background: 'transparent' }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(240,244,255,0.2)'; e.currentTarget.style.color = '#f0f4ff' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(240,244,255,0.08)'; e.currentTarget.style.color = 'rgba(240,244,255,0.5)' }}>
            {googleLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
              <>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66 2.84z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
                Continuar con Google
              </>
            )}
          </button>

          <p className="text-sm text-center" style={{ color: 'rgba(240,244,255,0.3)' }}>
            ¿Sin cuenta?{' '}
            <Link href="/signup" style={{ color: AC }} className="font-medium hover:opacity-80 transition-opacity">
              Regístrate — 1 día gratis
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
