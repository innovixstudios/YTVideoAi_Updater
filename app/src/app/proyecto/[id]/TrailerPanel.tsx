'use client'
import { useState, useRef, useEffect } from 'react'
import { Proyecto, ElevenLabsVoice } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { Clapperboard, Sparkles, Loader2, Volume2, Mic, RefreshCw, Download, Scissors } from 'lucide-react'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

type ExternoVoice = { id: string; label: string; lang?: string; gender?: 'M' | 'F' }
type Provider = 'elevenlabs' | 'externo'

export default function TrailerPanel({ proyecto, onUpdate }: Props) {
  const [generandoGuion, setGenerandoGuion] = useState(false)
  const [ttsProvider, setTtsProvider] = useState<Provider>('elevenlabs')
  const [voices, setVoices] = useState<ElevenLabsVoice[]>([])
  const [externoVoices, setExternoVoices] = useState<ExternoVoice[]>([])
  const [loadingVoices, setLoadingVoices] = useState(false)
  const [selectedVoice, setSelectedVoice] = useState<{ voice_id: string; name: string } | null>(null)
  const [generandoAudio, setGenerandoAudio] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [playingPreview, setPlayingPreview] = useState<string | null>(null)
  const previewAudioRef = useRef<HTMLAudioElement | null>(null)
  const [externoDisponible, setExternoDisponible] = useState(false)
  useEffect(() => {
    fetch('/api/external-tts/status').then(r => r.json()).then(d => setExternoDisponible(!!d.available)).catch(() => {})
  }, [])

  const trailer = proyecto.trailer

  async function generarGuion() {
    setGenerandoGuion(true)
    const res = await fetch('/api/trailer/generar-guion', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id }),
    })
    const data = await res.json()
    setGenerandoGuion(false)
    if (data.guion) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success('Guion del trailer generado')
    } else {
      apiErrorToast(data.error || 'Error al generar el guion')
    }
  }

  async function loadVoices() {
    setLoadingVoices(true)
    if (ttsProvider === 'externo') {
      const res = await fetch('/api/local-tts/voices')
      const data = await res.json()
      setExternoVoices(data.externo?.voices ?? [])
    } else {
      const res = await fetch('/api/elevenlabs/voices')
      if (!res.ok) { toast.error('Error cargando voces. Verifica tu API key de ElevenLabs.'); setLoadingVoices(false); return }
      setVoices(await res.json())
    }
    setLoadingVoices(false)
  }

  function playPreview(voice: ElevenLabsVoice) {
    if (!voice.preview_url) return
    if (previewAudioRef.current) { previewAudioRef.current.pause(); previewAudioRef.current = null }
    if (playingPreview === voice.voice_id) { setPlayingPreview(null); return }
    const audio = new Audio(voice.preview_url)
    previewAudioRef.current = audio
    setPlayingPreview(voice.voice_id)
    audio.play()
    audio.onended = () => setPlayingPreview(null)
  }

  async function previewExterno(voiceId: string) {
    const key = `externo:${voiceId}`
    if (previewAudioRef.current) { previewAudioRef.current.pause(); previewAudioRef.current = null }
    if (playingPreview === key) { setPlayingPreview(null); return }
    setPlayingPreview(key)
    try {
      const res = await fetch('/api/local-tts/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engine: 'externo', voiceId }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Error al generar la muestra') }
      const blob = await res.blob()
      const audio = new Audio(URL.createObjectURL(blob))
      previewAudioRef.current = audio
      audio.onended = () => setPlayingPreview(null)
      audio.onerror = () => setPlayingPreview(null)
      await audio.play()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al reproducir')
      setPlayingPreview(null)
    }
  }

  async function generarAudio() {
    if (!selectedVoice) return toast.error('Selecciona una voz')
    if (ttsProvider === 'externo') {
      const status = await (await fetch('/api/external-tts/status')).json()
      if (!status.available) return toast.error('Tu programa de voces no está respondiendo — abrilo y volvé a intentar')
    }
    setGenerandoAudio(true)
    const res = await fetch('/api/trailer/generar-audio', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, voiceId: selectedVoice.voice_id, nombreVoz: selectedVoice.name, ttsProvider }),
    })
    const data = await res.json()
    setGenerandoAudio(false)
    if (data.nombreArchivoAudio) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success('Narración del trailer generada')
    } else {
      apiErrorToast(data.error || 'Error al generar el audio')
    }
  }

  async function exportar() {
    setExportando(true)
    const res = await fetch('/api/trailer/exportar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id }),
    })
    const data = await res.json()
    setExportando(false)
    if (data.nombreArchivo) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success('Trailer exportado')
    } else {
      apiErrorToast(data.error || 'Error al exportar')
    }
  }

  function download() {
    if (!trailer?.nombreArchivo) return
    const a = document.createElement('a')
    a.href = `/api/files/trailer?proyectoId=${proyecto.id}&filename=${trailer.nombreArchivo}`
    a.download = trailer.nombreArchivo
    a.click()
  }

  const noVoicesLoaded = ttsProvider === 'elevenlabs' ? voices.length === 0 : externoVoices.length === 0

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-bold text-base flex items-center gap-2" style={{ color: TXT }}>
          <Clapperboard className="w-4 h-4" style={{ color: AC }} /> Trailer
        </h3>
        <p className="text-xs mt-0.5" style={{ color: MUTED }}>
          Un video corto (15-60s) con una narración nueva que genera intriga e invita a ver el video completo —
          reusa imágenes/planos ya hechos como fondo silenciado.
        </p>
      </div>

      {/* Paso 1: guion */}
      <div className="rounded-2xl border p-4 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
        <p className="text-xs font-semibold" style={{ color: MUTED }}>1. Guion del trailer</p>
        {trailer?.guion ? (
          <>
            <p className="text-sm whitespace-pre-wrap" style={{ color: TXT }}>{trailer.guion}</p>
            <p className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.25)' }}>
              Planos de fondo: #{trailer.segmentIndices?.join(', #')}
            </p>
          </>
        ) : (
          <p className="text-sm" style={{ color: MUTED }}>Todavía no se generó el guion del trailer.</p>
        )}
        <button onClick={generarGuion} disabled={generandoGuion}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80 disabled:opacity-40"
          style={{ background: trailer?.guion ? 'rgba(240,244,255,0.04)' : 'rgba(43,122,255,0.08)', borderColor: trailer?.guion ? BORDER : 'rgba(43,122,255,0.35)', color: trailer?.guion ? MUTED : AC }}>
          {generandoGuion ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : trailer?.guion ? <RefreshCw className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
          {generandoGuion ? 'Generando...' : trailer?.guion ? 'Regenerar guion' : 'Generar guion'}
        </button>
      </div>

      {/* Paso 2: voz + audio */}
      {trailer?.guion && (
        <div className="rounded-2xl border p-4 space-y-4" style={{ background: CARD, borderColor: BORDER }}>
          <p className="text-xs font-semibold" style={{ color: MUTED }}>2. Voz de la narración</p>

          <div className="grid grid-cols-2 gap-2">
            {([
              { id: 'elevenlabs' as const, icon: '🎙️', label: 'ElevenLabs' },
              ...(externoDisponible ? [{ id: 'externo' as const, icon: '🔌', label: 'Tu programa' }] : []),
            ]).map(opt => {
              const active = ttsProvider === opt.id
              return (
                <button key={opt.id}
                  onClick={() => { setTtsProvider(opt.id); setSelectedVoice(null); setVoices([]); setExternoVoices([]) }}
                  className="p-2.5 rounded-xl border text-left transition-all text-sm font-medium"
                  style={{ background: active ? 'rgba(43,122,255,0.08)' : 'rgba(240,244,255,0.02)', borderColor: active ? AC : BORDER, color: active ? AC : TXT }}>
                  {opt.icon} {opt.label}
                </button>
              )
            })}
          </div>

          {noVoicesLoaded ? (
            <button onClick={loadVoices} disabled={loadingVoices}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all hover:opacity-80 disabled:opacity-40"
              style={{ background: 'rgba(43,122,255,0.08)', borderColor: 'rgba(43,122,255,0.35)', color: AC }}>
              {loadingVoices ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
              {loadingVoices ? 'Cargando...' : 'Cargar voces'}
            </button>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-0.5 rounded-xl border" style={{ borderColor: BORDER }}>
              {ttsProvider === 'externo' ? externoVoices.map(v => {
                const sel = selectedVoice?.voice_id === v.id
                const previewKey = `externo:${v.id}`
                return (
                  <div key={v.id} onClick={() => setSelectedVoice({ voice_id: v.id, name: v.label })}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition-all"
                    style={{ background: sel ? 'rgba(43,122,255,0.08)' : 'transparent' }}>
                    <span className="text-sm font-medium truncate" style={{ color: sel ? AC : TXT }}>{v.label}</span>
                    <button onClick={e => { e.stopPropagation(); previewExterno(v.id) }}
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all"
                      style={{ background: playingPreview === previewKey ? AC : 'rgba(240,244,255,0.06)', color: playingPreview === previewKey ? '#fff' : MUTED }}>
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              }) : voices.map(v => {
                const sel = selectedVoice?.voice_id === v.voice_id
                const isPreviewing = playingPreview === v.voice_id
                return (
                  <div key={v.voice_id} onClick={() => setSelectedVoice(v)}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition-all"
                    style={{ background: sel ? 'rgba(43,122,255,0.08)' : 'transparent' }}>
                    <span className="text-sm font-medium truncate" style={{ color: sel ? AC : TXT }}>{v.name}</span>
                    {v.preview_url && (
                      <button onClick={e => { e.stopPropagation(); playPreview(v) }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all"
                        style={{ background: isPreviewing ? AC : 'rgba(240,244,255,0.06)', color: isPreviewing ? '#fff' : MUTED }}>
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {selectedVoice && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl" style={{ background: 'rgba(43,122,255,0.07)', border: '1px solid rgba(43,122,255,0.15)' }}>
              <Mic className="w-3.5 h-3.5 shrink-0" style={{ color: AC }} />
              <span className="text-xs" style={{ color: TXT }}>Voz: <strong>{selectedVoice.name}</strong></span>
            </div>
          )}

          <button onClick={generarAudio} disabled={generandoAudio || !selectedVoice}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {generandoAudio ? <Loader2 className="w-4 h-4 animate-spin" /> : trailer?.audioGenerado ? <RefreshCw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
            {generandoAudio ? 'Generando...' : trailer?.audioGenerado ? 'Regenerar narración' : 'Generar narración'}
          </button>

          {trailer?.audioGenerado && trailer.nombreArchivoAudio && (
            <audio controls className="w-full" src={`/api/files/trailer?proyectoId=${proyecto.id}&filename=${trailer.nombreArchivoAudio}`} />
          )}
        </div>
      )}

      {/* Paso 3: exportar */}
      {trailer?.audioGenerado && (
        <div className="rounded-2xl border p-4 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
          <p className="text-xs font-semibold" style={{ color: MUTED }}>3. Exportar trailer</p>
          <button onClick={exportar} disabled={exportando}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {exportando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
            {exportando ? 'Exportando...' : trailer?.exportado ? 'Volver a exportar' : 'Exportar trailer'}
          </button>
          {trailer?.exportado && trailer.nombreArchivo && (
            <div className="space-y-2">
              <video controls className="w-full rounded-xl" style={{ maxHeight: 360, background: '#000' }}
                src={`/api/files/trailer?proyectoId=${proyecto.id}&filename=${trailer.nombreArchivo}`} />
              <button onClick={download}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-all hover:opacity-80"
                style={{ borderColor: 'rgba(34,197,94,0.3)', color: '#22c55e' }}>
                <Download className="w-3.5 h-3.5" /> Descargar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
