'use client'
import { useState, useRef, useEffect } from 'react'
import { useLang } from '@/context/LangContext'
import { Proyecto, ElevenLabsVoice } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import { Mic, Play, Pause, Volume2, Sparkles, RefreshCw, Download, Loader2, Upload } from 'lucide-react'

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

export default function Paso3View({ proyecto, onUpdate }: Props) {
  const { t } = useLang()
  const [ttsProvider, setTtsProvider] = useState<'elevenlabs' | 'externo'>('elevenlabs')
  const [voices, setVoices] = useState<ElevenLabsVoice[]>([])
  const [externoVoices, setExternoVoices] = useState<ExternoVoice[]>([])
  const [loadingVoices, setLoadingVoices] = useState(false)
  const [voiceSearch, setVoiceSearch] = useState('')
  const [selectedVoice, setSelectedVoice] = useState<{ voice_id: string; name: string } | null>(null)
  const [playingPreview, setPlayingPreview] = useState<string | null>(null)
  const [generatingAudio, setGeneratingAudio] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [uploadingAudio, setUploadingAudio] = useState(false)
  // "Tu programa" — a separate local app generating voices, detected with zero config: if it's
  // running on the agreed port, this option just appears; otherwise it's simply not shown.
  const [externoDisponible, setExternoDisponible] = useState(false)
  useEffect(() => {
    fetch('/api/external-tts/status').then(r => r.json()).then(d => setExternoDisponible(!!d.available)).catch(() => {})
  }, [])

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const previewAudioRef = useRef<HTMLAudioElement | null>(null)
  const audioFileRef = useRef<HTMLInputElement>(null)

  const paso3 = proyecto.paso3
  const hasAudio = paso3?.audioGenerado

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
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine: 'externo', voiceId }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d.error || 'Error al generar la muestra')
      }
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

  async function generateAudio() {
    if (!selectedVoice) return toast.error(t('seleccionarVoz'))
    if (ttsProvider === 'externo') {
      const status = await (await fetch('/api/external-tts/status')).json()
      if (!status.available) return toast.error('Tu programa de voces no está respondiendo — abrilo y volvé a intentar')
    }
    setGeneratingAudio(true)
    const res = await fetch('/api/generate/audio', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, voiceId: selectedVoice.voice_id, nombreVoz: selectedVoice.name, ttsProvider }),
    })
    const data = await res.json()
    setGeneratingAudio(false)
    if (data.filename) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      playCompletionSound()
      toast.success(t('audioGenerado'))
    } else {
      apiErrorToast(data.error || t('errorGenerar'))
    }
  }

  async function uploadOwnAudio(file: File) {
    if (!file.type.startsWith('audio/')) return toast.error('El archivo debe ser de audio (MP3 recomendado)')
    setUploadingAudio(true)
    try {
      const fd = new FormData()
      fd.append('audio', file)
      const res = await fetch(`/api/projects/${proyecto.id}/audio-upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      // Reset the cached player so it picks up the new file
      if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; setIsPlaying(false) }
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success('Audio cargado — continúa con la transcripción')
    } catch (e) { toast.error('Error al subir audio: ' + String(e)) }
    setUploadingAudio(false)
  }

  function togglePlay() {
    if (!audioRef.current) {
      audioRef.current = new Audio(`/api/files/audio?proyectoId=${proyecto.id}`)
      audioRef.current.onended = () => setIsPlaying(false)
    }
    if (isPlaying) { audioRef.current.pause(); setIsPlaying(false) }
    else { audioRef.current.play(); setIsPlaying(true) }
  }

  function downloadAudio() {
    const a = document.createElement('a')
    a.href = `/api/files/audio?proyectoId=${proyecto.id}`
    a.download = `${proyecto.nombre}-audio.mp3`
    a.click()
  }

  // Client-side only — the guion is already in the loaded project, no need for a server round
  // trip. Lets the user generate the narration in a different TTS tool, then use "sube tu propio
  // audio" below with the result.
  function downloadGuion() {
    if (!proyecto.paso1?.guion) return
    const blob = new Blob([proyecto.paso1.guion], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${proyecto.nombre}-guion.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredVoices = voices.filter(v =>
    v.name.toLowerCase().includes(voiceSearch.toLowerCase()) ||
    Object.values(v.labels || {}).some(l => l.toLowerCase().includes(voiceSearch.toLowerCase()))
  )
  const filteredExternoVoices = externoVoices.filter(v =>
    v.label.toLowerCase().includes(voiceSearch.toLowerCase()) || (v.lang ?? '').toLowerCase().includes(voiceSearch.toLowerCase())
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>{t('paso2')}</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>Genera el audio de tu guión con síntesis de voz</p>
        </div>
        <div className="flex items-center gap-2">
          {proyecto.paso1?.guion && (
            <button onClick={downloadGuion}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}
              title="Descargar el guion para generar el audio en otro programa">
              <Download className="w-3.5 h-3.5" /> Descargar guion
            </button>
          )}
          {hasAudio && (
            <button onClick={generateAudio} disabled={generatingAudio || !selectedVoice}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80 disabled:opacity-40"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
              <RefreshCw className={`w-3.5 h-3.5 ${generatingAudio ? 'animate-spin' : ''}`} />
              {t('regenerar')}
            </button>
          )}
        </div>
      </div>

      {/* Audio ready */}
      {hasAudio && (
        <div className="rounded-2xl border p-4 flex items-center gap-4"
          style={{ background: 'rgba(34,197,94,0.06)', borderColor: 'rgba(34,197,94,0.2)' }}>
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(34,197,94,0.12)', color: '#22c55e' }}>
            <Mic className="w-4 h-4" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold" style={{ color: '#22c55e' }}>{t('audioGenerado')}</p>
            {paso3?.nombreVoz && (
              <p className="text-xs mt-0.5" style={{ color: MUTED }}>Voz: {paso3.nombreVoz}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={togglePlay}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium border transition-all hover:opacity-80"
              style={{ background: 'rgba(240,244,255,0.05)', borderColor: BORDER, color: TXT }}>
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {isPlaying ? 'Pausar' : 'Escuchar'}
            </button>
            <button onClick={downloadAudio}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-sm transition-all hover:opacity-80"
              style={{ color: MUTED }}
              onMouseEnter={e => (e.currentTarget.style.color = TXT)}
              onMouseLeave={e => (e.currentTarget.style.color = MUTED)}>
              <Download className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Upload own audio */}
      <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
        <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
          O sube tu propio audio
        </p>
        <div
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) uploadOwnAudio(f) }}
          onClick={() => !uploadingAudio && audioFileRef.current?.click()}
          className="rounded-xl border border-dashed flex items-center gap-3 px-4 py-3.5 cursor-pointer transition-all hover:opacity-80"
          style={{ borderColor: 'rgba(43,122,255,0.3)', background: 'rgba(43,122,255,0.04)' }}>
          {uploadingAudio
            ? <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: AC }} />
            : <Upload className="w-4 h-4 shrink-0" style={{ color: AC }} />}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium" style={{ color: TXT }}>
              {uploadingAudio ? 'Subiendo audio…' : 'Arrastra o haz clic para subir tu narración'}
            </p>
            <p className="text-xs mt-0.5" style={{ color: MUTED }}>
              MP3 recomendado · sin costo de TTS · luego se transcribe normal para sincronizar los planos
            </p>
          </div>
        </div>
        <input ref={audioFileRef} type="file" accept="audio/*" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) uploadOwnAudio(f); e.target.value = '' }} />
      </div>

      {/* TTS Provider */}
      <div className="rounded-2xl border p-5 space-y-4" style={{ background: CARD, borderColor: BORDER }}>
        <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
          {t('seleccionarVoz')}
        </p>

        {/* Provider toggle */}
        <div className="grid grid-cols-2 gap-2">
          {([
            { id: 'elevenlabs' as const, icon: '🎙️', label: 'ElevenLabs', desc: 'Mejor calidad · requiere API key' },
            ...(externoDisponible ? [{ id: 'externo' as const, icon: '🔌', label: 'Tu programa', desc: 'Voces generadas por tu propio programa' }] : []),
          ]).map(opt => {
            const active = ttsProvider === opt.id
            return (
              <button key={opt.id}
                onClick={() => { setTtsProvider(opt.id); setSelectedVoice(null); setVoices([]); setExternoVoices([]) }}
                className="p-3.5 rounded-xl border text-left transition-all"
                style={{
                  background: active ? 'rgba(43,122,255,0.08)' : 'rgba(240,244,255,0.02)',
                  borderColor: active ? AC : BORDER,
                }}>
                <p className="text-sm font-semibold mb-0.5" style={{ color: active ? AC : TXT }}>{opt.icon} {opt.label}</p>
                <p className="text-xs" style={{ color: MUTED }}>{opt.desc}</p>
              </button>
            )
          })}
        </div>

        {/* Voice list */}
        {(ttsProvider === 'elevenlabs' ? voices.length === 0 : externoVoices.length === 0) ? (
          <button onClick={loadVoices} disabled={loadingVoices}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            {loadingVoices ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
            {loadingVoices ? t('loadingVoices') : t('cargarVoces')}
          </button>
        ) : (
          <>
            <input placeholder={t('voiceSearch')} value={voiceSearch} onChange={e => setVoiceSearch(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border outline-none text-sm"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
              onFocus={e => (e.currentTarget.style.borderColor = AC)}
              onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
            <div className="max-h-56 overflow-y-auto space-y-0.5 rounded-xl border" style={{ borderColor: BORDER }}>
              {ttsProvider === 'externo' ? filteredExternoVoices.map(v => {
                const sel = selectedVoice?.voice_id === v.id
                const previewKey = `externo:${v.id}`
                return (
                  <div key={v.id} onClick={() => setSelectedVoice({ voice_id: v.id, name: v.label })}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition-all"
                    style={{ background: sel ? 'rgba(43,122,255,0.08)' : 'transparent' }}
                    onMouseEnter={e => { if (!sel) e.currentTarget.style.background = 'rgba(240,244,255,0.03)' }}
                    onMouseLeave={e => { if (!sel) e.currentTarget.style.background = 'transparent' }}>
                    <span className="text-sm font-medium truncate" style={{ color: sel ? AC : TXT }}>{v.label}</span>
                    <button onClick={e => { e.stopPropagation(); previewExterno(v.id) }}
                      title="Escuchar muestra"
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all"
                      style={{
                        background: playingPreview === previewKey ? AC : 'rgba(240,244,255,0.06)',
                        color: playingPreview === previewKey ? '#fff' : MUTED,
                      }}>
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              }) : filteredVoices.map(v => {
                const sel = selectedVoice?.voice_id === v.voice_id
                return (
                  <div key={v.voice_id} onClick={() => setSelectedVoice(v)}
                    className="flex items-center justify-between px-3 py-2.5 cursor-pointer transition-all"
                    style={{ background: sel ? 'rgba(43,122,255,0.08)' : 'transparent' }}
                    onMouseEnter={e => { if (!sel) e.currentTarget.style.background = 'rgba(240,244,255,0.03)' }}
                    onMouseLeave={e => { if (!sel) e.currentTarget.style.background = 'transparent' }}>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium" style={{ color: sel ? AC : TXT }}>{v.name}</span>
                      {v.labels && Object.entries(v.labels).slice(0, 2).map(([k, val]) => (
                        <span key={k} className="text-[10px] px-1.5 py-0.5 rounded"
                          style={{ background: 'rgba(43,122,255,0.1)', color: AC }}>{val}</span>
                      ))}
                    </div>
                    {v.preview_url && (
                      <button onClick={e => { e.stopPropagation(); playPreview(v) }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all"
                        style={{
                          background: playingPreview === v.voice_id ? AC : 'rgba(240,244,255,0.06)',
                          color: playingPreview === v.voice_id ? '#fff' : MUTED,
                        }}>
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* Selected voice */}
      {selectedVoice && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl"
          style={{ background: 'rgba(43,122,255,0.07)', border: `1px solid rgba(43,122,255,0.15)` }}>
          <Mic className="w-4 h-4 shrink-0" style={{ color: AC }} />
          <span className="text-sm" style={{ color: TXT }}>
            Voz seleccionada: <strong>{selectedVoice.name}</strong>
          </span>
          <span className="text-xs px-2 py-0.5 rounded ml-auto font-mono"
            style={{ background: 'rgba(240,244,255,0.06)', color: MUTED }}>
            {ttsProvider === 'externo' ? '🔌 Tu programa' : '🎙️ ElevenLabs'}
          </span>
        </div>
      )}

      {/* Generate */}
      <button onClick={generateAudio} disabled={generatingAudio || !selectedVoice}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
        style={{ background: AC, color: '#fff' }}>
        {generatingAudio ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {generatingAudio ? 'Generando audio y transcribiendo...' : hasAudio ? t('regenerar') : t('generarAudio')}
      </button>
    </div>
  )
}
