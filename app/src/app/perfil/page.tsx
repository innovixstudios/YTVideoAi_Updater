'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { toast } from 'sonner'
import {
  Mail, Lock, Eye, EyeOff, LogOut, Loader2, CheckCircle,
  Crown, Calendar, Film, Zap, Shield, Star, HardDrive, Trash2, RefreshCw,
  Download, Upload, DatabaseBackup, FolderOpen, FolderCog
} from 'lucide-react'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const PLANES = [
  { id: 'free', label: '1 día gratis', price: '$0', period: '1 día', color: '#64748b', icon: <Zap className="w-4 h-4" /> },
  { id: 'mes', label: 'Mensual', price: '$10', period: '/mes', color: AC, icon: <Star className="w-4 h-4" /> },
  { id: 'tri', label: 'Trimestral', price: '$25', period: '/3 meses', color: '#8b5cf6', icon: <Crown className="w-4 h-4" /> },
  { id: 'semi', label: 'Semestral', price: '$50', period: '/6 meses', color: '#06b6d4', icon: <Shield className="w-4 h-4" /> },
  { id: 'anual', label: 'Anual', price: '$100', period: '/año', color: '#f59e0b', icon: <Crown className="w-4 h-4" /> },
]

const PERIOD_DAYS: Record<string, number> = { free: 1, mes: 30, tri: 90, semi: 180, anual: 365 }

function fmtBytes(b: number): string {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function DarkInput({ type = 'text', value, onChange, placeholder, disabled = false }: {
  type?: string; value: string; onChange?: (v: string) => void
  placeholder?: string; disabled?: boolean
}) {
  return (
    <input type={type} value={value} disabled={disabled}
      onChange={onChange ? e => onChange(e.target.value) : undefined}
      placeholder={placeholder}
      className="w-full h-10 px-3 rounded-xl border outline-none text-sm transition-colors disabled:opacity-50"
      style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
      onFocus={e => { if (!disabled) e.currentTarget.style.borderColor = AC }}
      onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
  )
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border p-6 ${className}`} style={{ background: CARD, borderColor: BORDER }}>
      {children}
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-mono uppercase tracking-[0.18em] mb-4" style={{ color: 'rgba(240,244,255,0.25)' }}>{children}</p>
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-mono mb-1.5" style={{ color: MUTED }}>{children}</p>
}

interface StorageProject { id: string; nombre: string; bytes: number; actualizadoEn: string }
interface StorageInfo { usedBytes: number; quotaBytes: number; projects: StorageProject[] }

type FramelyBridge = {
  data?: {
    getDir: () => Promise<string>
    openDir: () => Promise<void>
    chooseDir: () => Promise<{ ok: boolean; dataDir?: string; error?: string }>
  }
}

export default function PerfilPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState({ total: 0, completados: 0, thisWeek: 0 })
  const [storage, setStorage] = useState<StorageInfo | null>(null)
  const [clearingId, setClearingId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [dataDir, setDataDir] = useState<string | null>(null)
  const [changingDir, setChangingDir] = useState(false)

  // Password
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [savingPass, setSavingPass] = useState(false)

  const planId = (user?.user_metadata?.plan as string) ?? 'free'
  const planStart = user?.user_metadata?.plan_start
    ? new Date(user.user_metadata.plan_start as string)
    : user?.created_at ? new Date(user.created_at) : new Date()
  const currentPlan = PLANES.find(p => p.id === planId) ?? PLANES[0]
  const diasTotal = PERIOD_DAYS[planId] ?? 1
  const diasElapsed = Math.floor((Date.now() - planStart.getTime()) / 86400000)
  const diasRestantes = Math.max(0, diasTotal - diasElapsed)
  const planExpired = diasRestantes === 0
  const diasVencido = Math.max(1, diasElapsed - diasTotal + 1)

  const fetchStorage = useCallback(() => {
    fetch('/api/storage').then(r => r.json()).then(setStorage).catch(() => {})
  }, [])

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push('/login'); return }
      setUser(data.user)
      setLoading(false)
    })
    fetch('/api/projects').then(r => r.json()).then(data => {
      if (Array.isArray(data)) {
        setStats({
          total: data.length,
          completados: data.filter((p: { status: string }) => p.status === 'completado').length,
          thisWeek: data.filter((p: { actualizadoEn: string }) => (Date.now() - new Date(p.actualizadoEn).getTime()) < 7 * 86400000).length,
        })
      }
    }).catch(() => {})
    fetchStorage()
    const bridge = (window as unknown as { framely?: FramelyBridge }).framely
    bridge?.data?.getDir().then(setDataDir).catch(() => {})
  }, [router, fetchStorage])

  async function handleOpenDataDir() {
    const bridge = (window as unknown as { framely?: FramelyBridge }).framely
    await bridge?.data?.openDir()
  }

  async function handleChooseDataDir() {
    const bridge = (window as unknown as { framely?: FramelyBridge }).framely
    if (!bridge?.data) return
    if (!confirm('Se van a mover todos tus proyectos y configuración a la carpeta que elijas. La app necesita reiniciarse después. ¿Continuar?')) return
    setChangingDir(true)
    const res = await bridge.data.chooseDir()
    setChangingDir(false)
    if (res.ok && res.dataDir) {
      setDataDir(res.dataDir)
      toast.success('Carpeta cambiada — reiniciá Framely Studio para que tome efecto', { duration: 6000 })
    } else if (res.error) {
      toast.error(res.error)
    }
  }

  async function handleChangePassword() {
    if (!newPass.trim()) return toast.error('Escribe una nueva contraseña')
    if (newPass.length < 6) return toast.error('Mínimo 6 caracteres')
    if (newPass !== confirmPass) return toast.error('Las contraseñas no coinciden')
    setSavingPass(true)
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password: newPass })
    setSavingPass(false)
    if (error) { toast.error(error.message); return }
    toast.success('Contraseña actualizada')
    setNewPass(''); setConfirmPass('')
  }

  const importFileRef = useRef<HTMLInputElement>(null)

  async function handleExportProfile() {
    setExporting(true)
    try {
      const res = await fetch('/api/profile/export')
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `HTTP ${res.status}`) }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `framely-backup-${new Date().toISOString().slice(0, 10)}.zip`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Backup descargado')
    } catch (e) {
      toast.error('Error al exportar: ' + String(e))
    }
    setExporting(false)
  }

  async function handleImportProfile(file: File) {
    if (!confirm('Esto restaurará proyectos, personajes, prompts y estilos desde el backup, sobrescribiendo lo que coincida por nombre de archivo. No se borra nada que no esté en el backup. ¿Continuar?')) return
    setImporting(true)
    try {
      // Raw binary body instead of multipart/FormData — Next.js/undici's req.formData() parser
      // chokes on larger multipart uploads ("Failed to parse body as FormData"); a plain binary
      // body has no such parsing step, just a byte stream read on the server side.
      const res = await fetch('/api/profile/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/zip', 'X-Filename': encodeURIComponent(file.name) },
        body: file,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(`Backup restaurado — ${data.filesRestored} archivo(s)`)
      fetchStorage()
    } catch (e) {
      toast.error('Error al importar: ' + String(e))
    }
    setImporting(false)
  }

  async function clearMedia(projectId: string, nombre: string) {
    if (!confirm(`¿Borrar archivos generados de "${nombre}"?\n\nSe eliminarán imágenes, audio y video. El guión y configuración se conservan.`)) return
    setClearingId(projectId)
    const res = await fetch(`/api/projects/${projectId}/media`, { method: 'DELETE' })
    setClearingId(null)
    if (res.ok) { toast.success('Espacio liberado'); fetchStorage() }
    else toast.error('Error al liberar espacio')
  }

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <Loader2 className="w-6 h-6 animate-spin" style={{ color: AC }} />
    </div>
  )

  const storagePercent = storage ? Math.min(100, (storage.usedBytes / storage.quotaBytes) * 100) : 0
  const storageColor = storagePercent > 90 ? '#ef4444' : storagePercent > 70 ? '#f59e0b' : AC

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-3xl mx-auto px-6 py-10 space-y-8">

        {/* Header */}
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-2" style={{ color: AC }}>— Cuenta —</p>
            <h1 className="font-black text-4xl tracking-tighter" style={{ lineHeight: 0.9 }}>Mi perfil</h1>
          </div>
          <button onClick={handleLogout}
            className="flex items-center gap-2 px-4 py-2 rounded-xl border text-sm transition-all hover:opacity-80"
            style={{ borderColor: 'rgba(239,68,68,0.2)', color: 'rgba(239,68,68,0.7)', background: 'rgba(239,68,68,0.06)' }}>
            <LogOut className="w-3.5 h-3.5" /> Cerrar sesión
          </button>
        </div>

        {/* Avatar + email */}
        <Card>
          <SectionLabel>Información de cuenta</SectionLabel>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center font-black text-xl shrink-0"
              style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>
              {user?.email?.slice(0, 2).toUpperCase() ?? '?'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-lg truncate">{user?.email?.split('@')[0]}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <Mail className="w-3 h-3" style={{ color: MUTED }} />
                <p className="text-sm truncate" style={{ color: MUTED }}>{user?.email}</p>
              </div>
            </div>
            {user?.email_confirmed_at && (
              <div className="flex items-center gap-1.5 text-xs shrink-0" style={{ color: '#22c55e' }}>
                <CheckCircle className="w-3.5 h-3.5" /> Verificado
              </div>
            )}
          </div>
          <div className="mt-5 pt-5 border-t grid grid-cols-2 gap-4" style={{ borderColor: BORDER }}>
            <div><FieldLabel>Email</FieldLabel><DarkInput value={user?.email ?? ''} disabled /></div>
            <div><FieldLabel>Miembro desde</FieldLabel>
              <DarkInput value={user?.created_at ? new Date(user.created_at).toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' }) : ''} disabled />
            </div>
          </div>
        </Card>

        {/* Plan */}
        <Card>
          <SectionLabel>Plan activo</SectionLabel>
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: 'rgba(43,122,255,0.15)', color: currentPlan.color }}>
              {currentPlan.icon}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="font-bold text-lg">Plan {currentPlan.label}</p>
                <span className="text-xs px-2 py-0.5 rounded font-mono font-bold"
                  style={{ background: 'rgba(43,122,255,0.12)', color: AC }}>
                  {currentPlan.price}{currentPlan.period}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-1 text-sm"
                style={{ color: planExpired ? '#ef4444' : diasRestantes <= 3 ? '#f59e0b' : '#22c55e' }}>
                <Calendar className="w-3.5 h-3.5" />
                {planExpired
                  ? `Plan vencido — hace ${diasVencido} día${diasVencido === 1 ? '' : 's'}`
                  : diasRestantes === 1 ? 'Vence hoy' : `${diasRestantes} días restantes`}
              </div>
            </div>
          </div>

          {!planExpired && (
            <div className="mb-6 space-y-2">
              <div className="flex justify-between text-xs font-mono" style={{ color: MUTED }}>
                <span>Tiempo restante</span><span>{diasRestantes}/{diasTotal}d</span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(240,244,255,0.06)' }}>
                <div className="h-full rounded-full transition-all"
                  style={{ width: `${(diasRestantes / diasTotal) * 100}%`, background: diasRestantes <= 3 ? '#f59e0b' : AC }} />
              </div>
            </div>
          )}

          <p className="text-[10px] font-mono uppercase tracking-[0.18em] mb-3" style={{ color: 'rgba(240,244,255,0.25)' }}>Actualizar plan</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PLANES.filter(p => p.id !== 'free').map(plan => {
              const isActive = planId === plan.id
              return (
                <div key={plan.id} className="p-3.5 rounded-xl border text-center"
                  style={{ background: isActive ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: isActive ? AC : BORDER }}>
                  <div className="flex justify-center mb-1.5" style={{ color: isActive ? AC : MUTED }}>{plan.icon}</div>
                  <p className="text-xs font-semibold mb-0.5" style={{ color: isActive ? AC : TXT }}>{plan.label}</p>
                  <p className="font-black text-base" style={{ color: isActive ? AC : TXT }}>{plan.price}</p>
                  <p className="text-[10px] font-mono" style={{ color: MUTED }}>{plan.period}</p>
                  {isActive && <span className="inline-block mt-1.5 text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded"
                    style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>activo</span>}
                </div>
              )
            })}
          </div>
          <p className="text-xs mt-4 text-center" style={{ color: 'rgba(240,244,255,0.2)' }}>
            Contacta para cambiar de plan
          </p>
        </Card>

        {/* Storage */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <SectionLabel>Almacenamiento</SectionLabel>
            <button onClick={fetchStorage} className="p-1.5 rounded-lg transition-all hover:opacity-80" style={{ color: MUTED }}>
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {storage ? (
            <>
              <div className="flex items-end justify-between mb-2">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4" style={{ color: storageColor }} />
                  <span className="font-bold text-2xl tracking-tighter" style={{ color: storageColor }}>
                    {fmtBytes(storage.usedBytes)}
                  </span>
                </div>
                <span className="text-sm font-mono" style={{ color: MUTED }}>
                  de {fmtBytes(storage.quotaBytes)}
                </span>
              </div>

              <div className="h-2 rounded-full overflow-hidden mb-1" style={{ background: 'rgba(240,244,255,0.06)' }}>
                <div className="h-full rounded-full transition-all"
                  style={{ width: `${storagePercent}%`, background: storageColor }} />
              </div>
              <p className="text-xs text-right font-mono" style={{ color: MUTED }}>
                {storagePercent.toFixed(1)}% usado · {fmtBytes(storage.quotaBytes - storage.usedBytes)} disponible
              </p>

              {storagePercent > 80 && (
                <div className="mt-3 p-3 rounded-xl text-xs"
                  style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#ef4444' }}>
                  ⚠ Espacio casi lleno. Libera archivos de proyectos para continuar generando.
                </div>
              )}

              {/* Per-project breakdown */}
              {storage.projects.filter(p => p.bytes > 0).length > 0 && (
                <div className="mt-5 space-y-2">
                  <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
                    Por proyecto
                  </p>
                  {storage.projects
                    .filter(p => p.bytes > 0)
                    .sort((a, b) => b.bytes - a.bytes)
                    .map(p => {
                      const pct = storage.quotaBytes ? (p.bytes / storage.quotaBytes) * 100 : 0
                      return (
                        <div key={p.id} className="flex items-center gap-3 py-2.5 px-3 rounded-xl border"
                          style={{ background: 'rgba(240,244,255,0.02)', borderColor: BORDER }}>
                          <Film className="w-3.5 h-3.5 shrink-0" style={{ color: MUTED }} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                              <p className="text-sm font-medium truncate pr-2">{p.nombre}</p>
                              <span className="text-xs font-mono shrink-0" style={{ color: MUTED }}>{fmtBytes(p.bytes)}</span>
                            </div>
                            <div className="h-1 rounded-full overflow-hidden" style={{ background: 'rgba(240,244,255,0.06)' }}>
                              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: AC }} />
                            </div>
                          </div>
                          <button onClick={() => clearMedia(p.id, p.nombre)} disabled={clearingId === p.id}
                            title="Liberar espacio (borra imágenes, audio y video)"
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs transition-all hover:opacity-80 disabled:opacity-40 shrink-0"
                            style={{ borderColor: 'rgba(239,68,68,0.2)', color: 'rgba(239,68,68,0.6)', background: 'rgba(239,68,68,0.06)' }}>
                            {clearingId === p.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                            Liberar
                          </button>
                        </div>
                      )
                    })}
                </div>
              )}

              {storage.projects.filter(p => p.bytes > 0).length === 0 && (
                <p className="text-xs mt-4 text-center" style={{ color: MUTED }}>
                  No hay archivos generados aún
                </p>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2 text-sm" style={{ color: MUTED }}>
              <Loader2 className="w-4 h-4 animate-spin" /> Calculando...
            </div>
          )}
        </Card>

        {/* Data folder — only present inside the Electron desktop build */}
        {dataDir && (
          <Card>
            <SectionLabel>Carpeta de datos</SectionLabel>
            <div className="flex items-start gap-3 mb-4">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}>
                <FolderOpen className="w-4 h-4" />
              </div>
              <p className="text-sm" style={{ color: MUTED }}>
                Acá viven tus proyectos, personajes y config — fuera de la carpeta de instalación, para que
                actualizar o desinstalar Framely Studio nunca los borre.
              </p>
            </div>
            <div className="p-3 rounded-xl border mb-4 font-mono text-xs break-all" style={{ background: 'rgba(240,244,255,0.03)', borderColor: BORDER, color: TXT }}>
              {dataDir}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button onClick={handleOpenDataDir}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border font-semibold text-sm transition-all hover:opacity-80"
                style={{ borderColor: BORDER, color: TXT, background: 'rgba(240,244,255,0.04)' }}>
                <FolderOpen className="w-4 h-4" /> Abrir carpeta
              </button>
              <button onClick={handleChooseDataDir} disabled={changingDir}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border font-semibold text-sm transition-all hover:opacity-80 disabled:opacity-40"
                style={{ borderColor: BORDER, color: TXT, background: 'rgba(240,244,255,0.04)' }}>
                {changingDir ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderCog className="w-4 h-4" />}
                {changingDir ? 'Moviendo...' : 'Cambiar carpeta'}
              </button>
            </div>
            <p className="text-xs mt-3" style={{ color: 'rgba(240,244,255,0.25)' }}>
              Para una copia extra, arrastrá esta carpeta a un USB o a Dropbox/Google Drive de vez en cuando.
            </p>
          </Card>
        )}

        {/* Backup */}
        <Card>
          <SectionLabel>Backup de tu perfil</SectionLabel>
          <div className="flex items-start gap-3 mb-5">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}>
              <DatabaseBackup className="w-4 h-4" />
            </div>
            <p className="text-sm" style={{ color: MUTED }}>
              Descarga un .zip con todos tus proyectos, personajes, prompts y estilos. Tus API keys nunca se incluyen — viven aparte, cifradas.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <button onClick={handleExportProfile} disabled={exporting}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
              style={{ background: AC, color: '#fff' }}>
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {exporting ? 'Generando...' : 'Descargar backup'}
            </button>
            <button onClick={() => !importing && importFileRef.current?.click()} disabled={importing}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border font-semibold text-sm transition-all hover:opacity-80 disabled:opacity-40"
              style={{ borderColor: BORDER, color: TXT, background: 'rgba(240,244,255,0.04)' }}>
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {importing ? 'Restaurando...' : 'Restaurar backup'}
            </button>
            <input ref={importFileRef} type="file" accept=".zip,application/zip" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleImportProfile(f); e.target.value = '' }} />
          </div>
        </Card>

        {/* Stats */}
        <Card>
          <SectionLabel>Actividad</SectionLabel>
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Proyectos', value: stats.total, icon: <Film className="w-4 h-4" /> },
              { label: 'Completados', value: stats.completados, icon: <CheckCircle className="w-4 h-4" /> },
              { label: 'Esta semana', value: stats.thisWeek, icon: <Zap className="w-4 h-4" /> },
            ].map((s, i) => (
              <div key={i} className="text-center p-4 rounded-xl" style={{ background: 'rgba(240,244,255,0.02)' }}>
                <div className="flex justify-center mb-2" style={{ color: AC }}>{s.icon}</div>
                <p className="font-black text-3xl tracking-tighter mb-0.5">{s.value}</p>
                <p className="text-xs font-mono" style={{ color: MUTED }}>{s.label}</p>
              </div>
            ))}
          </div>
        </Card>

        {/* Change password */}
        <Card>
          <SectionLabel>Seguridad</SectionLabel>
          <div className="space-y-4">
            <div>
              <FieldLabel>Nueva contraseña</FieldLabel>
              <div className="relative">
                <DarkInput type={showNew ? 'text' : 'password'} value={newPass} onChange={setNewPass} placeholder="Mínimo 6 caracteres" />
                <button type="button" onClick={() => setShowNew(!showNew)}
                  className="absolute right-3 top-2.5 opacity-40 hover:opacity-100 transition-opacity">
                  {showNew ? <Eye className="w-4 h-4" style={{ color: TXT }} /> : <EyeOff className="w-4 h-4" style={{ color: TXT }} />}
                </button>
              </div>
            </div>
            <div>
              <FieldLabel>Confirmar contraseña</FieldLabel>
              <div className="relative">
                <DarkInput type={showConfirm ? 'text' : 'password'} value={confirmPass} onChange={setConfirmPass} placeholder="Repite la contraseña" />
                <button type="button" onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute right-3 top-2.5 opacity-40 hover:opacity-100 transition-opacity">
                  {showConfirm ? <Eye className="w-4 h-4" style={{ color: TXT }} /> : <EyeOff className="w-4 h-4" style={{ color: TXT }} />}
                </button>
              </div>
            </div>
            {newPass && confirmPass && newPass !== confirmPass && (
              <p className="text-xs" style={{ color: '#ef4444' }}>Las contraseñas no coinciden</p>
            )}
            <div className="flex justify-end">
              <button onClick={handleChangePassword} disabled={savingPass || !newPass || !confirmPass}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: AC, color: '#fff' }}>
                {savingPass ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                {savingPass ? 'Guardando...' : 'Cambiar contraseña'}
              </button>
            </div>
          </div>
        </Card>

        {/* Danger */}
        <div className="rounded-2xl border p-6" style={{ background: 'rgba(239,68,68,0.04)', borderColor: 'rgba(239,68,68,0.12)' }}>
          <p className="text-[10px] font-mono uppercase tracking-[0.18em] mb-4" style={{ color: 'rgba(239,68,68,0.4)' }}>Zona de peligro</p>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">Cerrar sesión</p>
              <p className="text-xs mt-0.5" style={{ color: MUTED }}>Salir en este dispositivo</p>
            </div>
            <button onClick={handleLogout}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all hover:opacity-80"
              style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)' }}>
              <LogOut className="w-3.5 h-3.5" /> Cerrar sesión
            </button>
          </div>
        </div>

      </div>
    </div>
  )
}
