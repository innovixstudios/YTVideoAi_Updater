'use client'
import { useEffect, useState } from 'react'
import { Loader2, MonitorX } from 'lucide-react'

type Status = 'checking' | 'ok' | 'blocked' | 'error'

const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000

function deviceErrorMessage(error: string | undefined) {
  switch (error) {
    case 'device_limit_reached':
      return 'Ya activaste esta cuenta en el máximo de dispositivos permitidos. Contactá soporte para liberar uno.'
    case 'device_revoked':
      return 'Se revocó el acceso de este dispositivo desde soporte. Contactá soporte si creés que es un error.'
    default:
      return `No se pudo verificar el dispositivo (${error ?? 'error desconocido'}).`
  }
}

// Replaces the old separate serial-key activation window — ties app access to the SAME
// Supabase login the rest of the app already uses, capped at a small number of devices per
// account (enforced server-side by /api/device/register + the register_device RPC).
export default function DeviceGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('checking')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    async function check() {
      // No Electron bridge (e.g. running the Next.js app in a plain browser during dev) —
      // device-binding only makes sense inside the packaged desktop app, so skip the gate.
      const getMachineId = (window as unknown as { framely?: { device?: { getMachineId?: () => Promise<string> } } }).framely?.device?.getMachineId
      if (!getMachineId) { if (!cancelled) setStatus('ok'); return }

      try {
        const machineId = await getMachineId()
        const res = await fetch('/api/device/register', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ machineId }),
        })
        const data = await res.json()
        if (cancelled) return
        if (data.ok) { setStatus('ok'); return }
        setStatus('blocked')
        setMessage(deviceErrorMessage(data.error))
      } catch {
        if (!cancelled) { setStatus('error'); setMessage('No se pudo conectar para verificar el dispositivo. Revisá tu conexión.') }
      }
    }
    check()
    return () => { cancelled = true }
  }, [])

  // Periodic re-registration — the RPC is idempotent for an already-registered, non-revoked
  // device (it just bumps last_seen_at), so this doubles as a lightweight "is this account
  // still being used, and how often" signal for the admin panel without adding any new
  // backend endpoint. It also re-surfaces a block if the admin revokes access mid-session,
  // instead of that only being caught on the next full app restart.
  useEffect(() => {
    if (status !== 'ok') return
    const getMachineId = (window as unknown as { framely?: { device?: { getMachineId?: () => Promise<string> } } }).framely?.device?.getMachineId
    if (!getMachineId) return

    const id = setInterval(async () => {
      try {
        const machineId = await getMachineId()
        const res = await fetch('/api/device/register', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ machineId }),
        })
        const data = await res.json()
        if (!data.ok) {
          setStatus('blocked')
          setMessage(deviceErrorMessage(data.error))
        }
      } catch {
        // Transient network hiccup — don't kick the user out over a single failed heartbeat.
      }
    }, HEARTBEAT_INTERVAL_MS)

    return () => clearInterval(id)
  }, [status])

  if (status === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: '#06060a' }}>
        <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'rgba(240,244,255,0.3)' }} />
      </div>
    )
  }

  if (status === 'blocked' || status === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center px-6" style={{ background: '#06060a' }}>
        <div className="max-w-sm text-center space-y-4">
          <MonitorX className="w-8 h-8 mx-auto" style={{ color: '#f59e0b' }} />
          <p className="text-sm font-semibold" style={{ color: '#f0f4ff' }}>
            {status === 'blocked' ? 'Dispositivo no autorizado' : 'Error de conexión'}
          </p>
          <p className="text-xs leading-relaxed" style={{ color: 'rgba(240,244,255,0.5)' }}>{message}</p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
