'use client'
import { useRef, useState } from 'react'
import { Proyecto, MusicTrack } from '@/types'
import { toast } from 'sonner'
import { Volume2, Music, Upload, Trash2, Loader2, ChevronDown, Mic } from 'lucide-react'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
  /** Applied immediately (before the debounced save completes) so the live preview responds
   *  without waiting on a round-trip — wire these to whatever <audio>/<video> elements the
   *  editor is currently playing. */
  onVozVolume?: (v: number) => void
  onRecursosVolume?: (v: number) => void
  /** Classic editor has no video-clip-own-audio concept in preview (canvas rendering can't
   *  play audio) — VEO S does. Hide that slider where it wouldn't do anything live. */
  showRecursosVolume?: boolean
  /** Modo 'drama' has no separate narration track at all (Veo 3.1 bakes the voice into each
   *  clip) — this slider would control a track that doesn't exist, so it's hidden there. */
  showVozVolume?: boolean
}

function pct(v: number) { return Math.round(v * 100) }

export default function AudioMixerPanel({ proyecto, onUpdate, onVozVolume, onRecursosVolume, showRecursosVolume = true, showVozVolume = true }: Props) {
  const [open, setOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const mix = proyecto.audioMix ?? {}
  const vozVolumen = mix.vozVolumen ?? 1
  const recursosVolumen = mix.recursosVolumen ?? 1
  const musica = mix.musica ?? []

  function scheduleSave(audioMix: Proyecto['audioMix']) {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      await fetch(`/api/projects/${proyecto.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioMix }),
      })
    }, 500)
  }

  function updateMix(patch: Partial<NonNullable<Proyecto['audioMix']>>) {
    const next = { ...mix, ...patch }
    onUpdate({ ...proyecto, audioMix: next })
    scheduleSave(next)
  }

  function updateTrack(id: string, patch: Partial<MusicTrack>) {
    updateMix({ musica: musica.map(t => t.id === id ? { ...t, ...patch } : t) })
  }

  async function handleUpload(file: File) {
    if (!file.type.startsWith('audio/')) return toast.error('El archivo debe ser audio')
    setUploading(true)
    try {
      const res = await fetch(`/api/musica/upload?proyectoId=${proyecto.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) },
        body: file,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      onUpdate({ ...proyecto, audioMix: { ...mix, musica: [...musica, data.track] } })
      toast.success('Pista agregada')
    } catch (e) {
      toast.error('Error al subir: ' + String(e))
    }
    setUploading(false)
  }

  async function handleDelete(trackId: string) {
    onUpdate({ ...proyecto, audioMix: { ...mix, musica: musica.filter(t => t.id !== trackId) } })
    await fetch('/api/musica/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, trackId }),
    })
  }

  return (
    <div className="rounded-xl border" style={{ borderColor: BORDER, background: 'rgba(240,244,255,0.02)' }}>
      <button onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium transition-all hover:opacity-90"
        style={{ color: TXT }}>
        <Volume2 className="w-3.5 h-3.5" style={{ color: AC }} />
        <span className="flex-1 text-left">Mezcla de audio</span>
        {musica.length > 0 && (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded" style={{ background: 'rgba(240,244,255,0.06)', color: MUTED }}>
            {musica.length} pista{musica.length > 1 ? 's' : ''}
          </span>
        )}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} style={{ color: MUTED }} />
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-4 border-t" style={{ borderColor: BORDER }}>
          {/* Voz */}
          {showVozVolume && (
            <div className="space-y-1.5 pt-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: MUTED }}>
                  <Mic className="w-3 h-3" /> Voz / narración
                </span>
                <span className="text-[10px] font-mono" style={{ color: TXT }}>{pct(vozVolumen)}%</span>
              </div>
              <input type="range" min={0} max={2} step={0.05} value={vozVolumen}
                onChange={e => { const v = parseFloat(e.target.value); onVozVolume?.(v); updateMix({ vozVolumen: v }) }}
                className="w-full accent-blue-500" />
            </div>
          )}

          {/* Recursos (video clips' own audio) */}
          {showRecursosVolume && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: MUTED }}>
                  <Volume2 className="w-3 h-3" /> Audio original de los videos
                </span>
                <span className="text-[10px] font-mono" style={{ color: TXT }}>{pct(recursosVolumen)}%</span>
              </div>
              <input type="range" min={0} max={2} step={0.05} value={recursosVolumen}
                onChange={e => { const v = parseFloat(e.target.value); onRecursosVolume?.(v); updateMix({ recursosVolumen: v }) }}
                className="w-full accent-blue-500" />
            </div>
          )}

          {/* Música */}
          <div className="space-y-2 pt-1 border-t" style={{ borderColor: BORDER }}>
            <div className="flex items-center justify-between pt-2">
              <span className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: MUTED }}>
                <Music className="w-3 h-3" /> Música de fondo
              </span>
              <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
                className="flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-md border transition-all hover:opacity-80 disabled:opacity-40"
                style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.3)', color: AC }}>
                {uploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                Agregar pista
              </button>
              <input ref={fileInputRef} type="file" accept="audio/*" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f); e.target.value = '' }} />
            </div>

            {musica.length === 0 ? (
              <p className="text-[10px]" style={{ color: 'rgba(240,244,255,0.2)' }}>Sin pistas de música todavía.</p>
            ) : (
              <div className="space-y-2">
                {musica.map(track => (
                  <div key={track.id} className="rounded-lg border p-2 space-y-1.5" style={{ borderColor: BORDER, background: 'rgba(240,244,255,0.02)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] truncate flex-1" style={{ color: TXT }} title={track.nombre}>{track.nombre}</span>
                      <span className="text-[10px] font-mono shrink-0" style={{ color: MUTED }}>{pct(track.volumen)}%</span>
                      <button onClick={() => handleDelete(track.id)} className="shrink-0 opacity-50 hover:opacity-100 transition-opacity" style={{ color: '#f87171' }}>
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <input type="range" min={0} max={2} step={0.05} value={track.volumen}
                      onChange={e => updateTrack(track.id, { volumen: parseFloat(e.target.value) })}
                      className="w-full accent-blue-500" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
