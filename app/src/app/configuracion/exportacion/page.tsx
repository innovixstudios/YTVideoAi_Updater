'use client'
import { useState, useEffect, useRef } from 'react'
import { getExportDir, pickExportDir } from '@/lib/export-pack'
import { toast } from 'sonner'
import { FolderOutput, FolderOpen, Film, Upload, Trash2, Loader2 } from 'lucide-react'
import { Config, PantallaFinal } from '@/types'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

function PantallaFinalSection() {
  const [pf, setPf] = useState<PantallaFinal | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [duracion, setDuracion] = useState(5)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then((c: Config) => {
      setPf(c.pantallaFinal ?? null)
      if (c.pantallaFinal?.duracionSegundos) setDuracion(c.pantallaFinal.duracionSegundos)
      setLoading(false)
    })
  }, [])

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const isVideo = /\.(mp4|mov|webm|mkv)$/i.test(file.name)
    if (!isVideo && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast.error('Formato no soportado — usá mp4/mov/webm o jpg/png/webp')
      return
    }
    setUploading(true)
    try {
      const buf = await file.arrayBuffer()
      const qs = isVideo ? '' : `?duracionSegundos=${duracion}`
      const res = await fetch(`/api/pantalla-final${qs}`, {
        method: 'POST',
        headers: { 'x-filename': encodeURIComponent(file.name) },
        body: buf,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al subir')
      setPf(data.pantallaFinal)
      toast.success('Pantalla final guardada')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al subir')
    }
    setUploading(false)
  }

  async function handleRemove() {
    if (!confirm('¿Eliminar la pantalla final?')) return
    const res = await fetch('/api/pantalla-final', { method: 'DELETE' })
    if (res.ok) { setPf(null); toast.success('Pantalla final eliminada') }
    else toast.error('Error al eliminar')
  }

  if (loading) return null

  return (
    <div className="rounded-2xl border p-6" style={{ background: CARD, borderColor: BORDER }}>
      <div className="flex items-center gap-3 mb-5">
        <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>
          <Film className="w-4 h-4" />
        </div>
        <div>
          <p className="font-bold text-sm" style={{ color: TXT }}>Pantalla final</p>
          <p className="text-xs" style={{ color: MUTED }}>
            Imagen o video que se agrega automáticamente al final de CUALQUIER video exportado
            (Clásico, VEO S, Variable) — ej. un &quot;Suscribite&quot; o el logo de cierre.
          </p>
        </div>
      </div>

      {pf ? (
        <div className="space-y-3">
          <div className="rounded-xl overflow-hidden border" style={{ borderColor: BORDER, maxWidth: 320 }}>
            {pf.esVideo ? (
              <video src={`/api/files/pantalla-final?filename=${encodeURIComponent(pf.nombreArchivo)}`} controls className="w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/files/pantalla-final?filename=${encodeURIComponent(pf.nombreArchivo)}`} alt="Pantalla final" className="w-full" />
            )}
          </div>
          <p className="text-xs" style={{ color: MUTED }}>
            {pf.esVideo ? 'Video — se usa su propia duración.' : `Imagen — se muestra ${pf.duracionSegundos}s.`}
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
              className="flex items-center gap-2 px-4 py-2 rounded-xl font-medium text-sm border transition-all hover:opacity-80 disabled:opacity-40"
              style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Reemplazar
            </button>
            <button onClick={handleRemove}
              className="flex items-center gap-2 px-4 py-2 rounded-xl font-medium text-sm border transition-all hover:opacity-80"
              style={{ borderColor: 'rgba(239,68,68,0.3)', color: 'rgba(239,68,68,0.8)' }}>
              <Trash2 className="w-4 h-4" /> Eliminar
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="text-xs font-mono mb-1.5 block" style={{ color: MUTED }}>
              Duración si subís una imagen (segundos) — no aplica si subís un video
            </label>
            <input type="number" min={1} max={60} value={duracion} onChange={e => setDuracion(Number(e.target.value))}
              className="w-32 h-10 px-3 rounded-xl border outline-none text-sm"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }} />
          </div>
          <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Subir imagen o video
          </button>
        </div>
      )}
      <input ref={fileInputRef} type="file" accept="video/*,image/*" className="hidden" onChange={handleFile} />
    </div>
  )
}

export default function ExportacionPage() {
  const [dir, setDir] = useState<string | null>(() => getExportDir())
  const [picking, setPicking] = useState(false)

  async function handlePick() {
    setPicking(true)
    try {
      const picked = await pickExportDir()
      if (picked) { setDir(picked); toast.success('Carpeta de exportación guardada') }
    } catch (e) {
      toast.error(String(e))
    }
    setPicking(false)
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border p-6" style={{ background: CARD, borderColor: BORDER }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>
            <FolderOutput className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold text-sm" style={{ color: TXT }}>Carpeta de exportación</p>
            <p className="text-xs" style={{ color: MUTED }}>Se elige una sola vez — cada &quot;Pack YouTube&quot; crea ahí una subcarpeta por proyecto con el video, subtítulos, miniaturas y el texto para YouTube.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1 h-10 px-3 rounded-xl border flex items-center text-sm truncate"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: dir ? TXT : MUTED }}>
            {dir ?? 'Sin configurar'}
          </div>
          <button onClick={handlePick} disabled={picking}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40 shrink-0"
            style={{ background: AC, color: '#fff' }}>
            <FolderOpen className="w-4 h-4" /> {dir ? 'Cambiar carpeta' : 'Elegir carpeta'}
          </button>
        </div>
      </div>

      <PantallaFinalSection />
    </div>
  )
}
