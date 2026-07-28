'use client'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Hourglass, LogOut } from 'lucide-react'

export default function PendingPage() {
  const router = useRouter()

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-6" style={{ background: '#06060a' }}>
      <div className="max-w-sm text-center space-y-5">
        <Hourglass className="w-8 h-8 mx-auto" style={{ color: '#2b7aff' }} />
        <h1 className="font-black text-2xl tracking-tight" style={{ color: '#f0f4ff' }}>Cuenta en revisión</h1>
        <p className="text-sm leading-relaxed" style={{ color: 'rgba(240,244,255,0.5)' }}>
          Tu registro fue recibido. Un administrador tiene que habilitar tu cuenta antes de que puedas entrar —
          te avisaremos por correo cuando esté lista.
        </p>
        <button onClick={handleLogout}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-all hover:opacity-80"
          style={{ borderColor: 'rgba(240,244,255,0.12)', color: 'rgba(240,244,255,0.6)' }}>
          <LogOut className="w-3.5 h-3.5" /> Cerrar sesión
        </button>
      </div>
    </div>
  )
}
