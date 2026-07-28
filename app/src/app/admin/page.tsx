'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, HardDrive, Crown, RefreshCw, Users, CheckCircle2, XCircle } from 'lucide-react'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const PLANES = ['free', 'mes', 'tri', 'semi', 'anual']
const FEATURES: { key: string; label: string }[] = [
  { key: 'video_export', label: 'Exportar video' },
  { key: 'transcription', label: 'Transcripción' },
]

function fmtBytes(b: number) {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function fmtLastSeen(iso: string | null) {
  if (!iso) return 'nunca'
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 2) return 'ahora'
  if (mins < 60) return `hace ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `hace ${hours} h`
  return `hace ${Math.floor(hours / 24)} d`
}

interface AdminUser {
  id: string
  email: string
  role: string
  approved: boolean
  features: Record<string, boolean>
  plan: string
  storage_quota_mb: number
  used_bytes: number
  last_seen_at: string | null
  created_at: string
}

export default function AdminPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [saving, setSaving] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user || data.user.app_metadata?.role !== 'admin') {
        router.push('/dashboard'); return
      }
      fetchUsers()
    })
  }, [router])

  async function fetchUsers() {
    setLoading(true)
    const res = await fetch('/api/admin/users')
    if (!res.ok) { toast.error('Sin permisos'); router.push('/dashboard'); return }
    setUsers(await res.json())
    setLoading(false)
  }

  async function patchUser(userId: string, changes: Partial<Pick<AdminUser, 'approved' | 'role' | 'plan' | 'storage_quota_mb'>> & { features?: Record<string, boolean> }) {
    setSaving(userId)
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, ...changes }),
    })
    setSaving(null)
    if (res.ok) {
      setUsers(prev => prev.map(u => u.id === userId
        ? { ...u, ...changes, features: changes.features ? { ...u.features, ...changes.features } : u.features }
        : u))
    } else {
      const data = await res.json()
      toast.error(data.error ?? 'Error')
    }
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <Loader2 className="w-6 h-6 animate-spin" style={{ color: AC }} />
    </div>
  )

  const pendingCount = users.filter(u => !u.approved).length

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-6xl mx-auto px-6 py-10">

        {/* Header */}
        <div className="flex items-end justify-between mb-8">
          <div>
            <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-2" style={{ color: AC }}>— Super Admin —</p>
            <h1 className="font-black text-4xl tracking-tighter" style={{ lineHeight: 0.9 }}>Usuarios</h1>
          </div>
          <button onClick={fetchUsers} className="flex items-center gap-2 px-4 py-2 rounded-xl border text-sm transition-all hover:opacity-80"
            style={{ borderColor: BORDER, color: MUTED, background: CARD }}>
            <RefreshCw className="w-3.5 h-3.5" /> Actualizar
          </button>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total usuarios', value: users.length, icon: <Users className="w-4 h-4" /> },
            { label: 'Pendientes de aprobar', value: pendingCount, icon: <XCircle className="w-4 h-4" /> },
            { label: 'Admins', value: users.filter(u => u.role === 'admin').length, icon: <Crown className="w-4 h-4" /> },
            { label: 'Storage total', value: fmtBytes(users.reduce((a, u) => a + u.used_bytes, 0)), icon: <HardDrive className="w-4 h-4" /> },
          ].map((s, i) => (
            <div key={i} className="p-4 rounded-2xl border text-center" style={{ background: CARD, borderColor: BORDER }}>
              <div className="flex justify-center mb-2" style={{ color: AC }}>{s.icon}</div>
              <p className="font-black text-2xl tracking-tighter mb-0.5">{s.value}</p>
              <p className="text-xs font-mono" style={{ color: MUTED }}>{s.label}</p>
            </div>
          ))}
        </div>

        {/* Users table */}
        <div className="rounded-2xl border overflow-hidden" style={{ borderColor: BORDER }}>
          <div className="grid grid-cols-12 gap-3 px-4 py-2.5 text-[10px] font-mono uppercase tracking-wider"
            style={{ background: 'rgba(240,244,255,0.03)', color: 'rgba(240,244,255,0.3)', borderBottom: `1px solid ${BORDER}` }}>
            <div className="col-span-3">Email</div>
            <div className="col-span-1">Acceso</div>
            <div className="col-span-1">Rol</div>
            <div className="col-span-1">Plan</div>
            <div className="col-span-2">Features</div>
            <div className="col-span-2">Últ. actividad</div>
            <div className="col-span-1">Uso</div>
            <div className="col-span-1"></div>
          </div>

          {users.map((u, idx) => (
            <div key={u.id}
              className="grid grid-cols-12 gap-3 px-4 py-3 items-center text-sm"
              style={{
                borderBottom: idx < users.length - 1 ? `1px solid ${BORDER}` : 'none',
                background: !u.approved ? 'rgba(245,158,11,0.05)' : 'transparent',
              }}>

              {/* Email */}
              <div className="col-span-3 truncate" style={{ color: TXT }}>
                <p className="truncate text-sm">{u.email}</p>
                <p className="text-[10px] font-mono mt-0.5" style={{ color: MUTED }}>
                  {new Date(u.created_at).toLocaleDateString('es-ES')}
                </p>
              </div>

              {/* Aprobado / bloquear acceso */}
              <div className="col-span-1">
                <button
                  onClick={() => patchUser(u.id, { approved: !u.approved })}
                  disabled={saving === u.id}
                  className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                  style={{ background: u.approved ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.12)', color: u.approved ? '#22c55e' : '#f59e0b' }}>
                  {u.approved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  {u.approved ? 'Activo' : 'Pendiente'}
                </button>
              </div>

              {/* Rol */}
              <div className="col-span-1">
                <select value={u.role}
                  onChange={ev => patchUser(u.id, { role: ev.target.value })}
                  className="w-full h-8 px-2 rounded-lg border text-xs outline-none"
                  style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                </select>
              </div>

              {/* Plan */}
              <div className="col-span-1">
                <select value={u.plan}
                  onChange={ev => patchUser(u.id, { plan: ev.target.value })}
                  className="w-full h-8 px-2 rounded-lg border text-xs outline-none"
                  style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
                  {PLANES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>

              {/* Features */}
              <div className="col-span-2 flex flex-col gap-1">
                {FEATURES.map(f => {
                  const enabled = u.features[f.key] !== false
                  return (
                    <label key={f.key} className="flex items-center gap-1.5 text-[11px] cursor-pointer" style={{ color: enabled ? MUTED : '#ef4444' }}>
                      <input type="checkbox" checked={enabled}
                        onChange={ev => patchUser(u.id, { features: { [f.key]: ev.target.checked } })}
                        className="w-3 h-3" />
                      {f.label}
                    </label>
                  )
                })}
              </div>

              {/* Última actividad */}
              <div className="col-span-2">
                <p className="text-xs font-mono" style={{ color: MUTED }}>{fmtLastSeen(u.last_seen_at)}</p>
              </div>

              {/* Uso */}
              <div className="col-span-1">
                <p className="text-xs font-mono" style={{ color: MUTED }}>{fmtBytes(u.used_bytes)}</p>
              </div>

              {/* Saving indicator */}
              <div className="col-span-1 flex justify-end">
                {saving === u.id && <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: AC }} />}
              </div>
            </div>
          ))}
        </div>

        <p className="text-xs mt-4 text-center" style={{ color: 'rgba(240,244,255,0.2)' }}>
          Cambios de acceso/rol/features aplican en la próxima navegación del usuario · Sin recarga manual necesaria
        </p>
      </div>
    </div>
  )
}
