'use client'
import { useState, useRef, useEffect } from 'react'
import { Proyecto, ElevenLabsVoice } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import { Mic, Play, Pause, Volume2, Sparkles, Loader2, ChevronRight, RefreshCw, Download, Upload } from 'lucide-react'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
  onNext: () => void
}

type ExternoVoice = { id: string; label: string; lang?: string; gender?: 'M' | 'F' }

export default function PasoVeoSContinuidadAudioView({ proyecto, onUpdate, onNext }: Props) {
  const [ttsProvider, setTtsProvider] = useState<'elevenlabs' | 'externo'>('elevenlabs')
  const [voices, setVoices] = useState<ElevenLabsVoice[]>([])
  const [externoVoices, setExternoVoices] = useState<ExternoVoice[]>([])
  const [loadingVoices, setLoadingVoices] = useState(false)
  const [voiceSearch, setVoiceSearch] = useState('')
  const [selectedVoice, setSelectedVoice] = useState<{ voice_id: string; name: string } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [playingIdx, setPlayingIdx] = useState<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playingPreview, setPlayingPreview] = useState<string | null>(null)
  const previewAudioRef = useRef<HTMLAudioElement | null>(null)
  const [uploadingAudio, setUploadingAudio] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null)
  const audioFolderInputRef = useRef<HTMLInputElement>(null)
  // "Tu programa" — a separate local app generating voices, detected with zero config: if it's
  // running on the agreed port, this option just appears; otherwise it's simply not shown.
  const [externoDisponible, setExternoDisponible] = useState(false)
  useEffect(() => {
    fetch('/api/external-tts/status').then(r => r.json()).then(d => setExternoDisponible(!!d.available)).catch(() => {})
  }, [])

  const veoS = proyecto.continuidad
  const fragmentos = veoS?.fragmentos ?? []
  const hasAudio = fragmentos.length > 0 && fragmentos.every(f => f.audioGenerado)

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

  async function generarAudio() {
    if (!selectedVoice) return toast.error('Selecciona una voz')
    // A live check right before sending — the availability ping on mount can go stale if the
    // user's other program closed in the meantime.
    if (ttsProvider === 'externo') {
      const status = await (await fetch('/api/external-tts/status')).json()
      if (!status.available) return toast.error('Tu programa de voces no está respondiendo — abrilo y volvé a intentar')
    }
    setGenerating(true)
    const res = await fetch('/api/veos-continuidad/audio', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, voiceId: selectedVoice.voice_id, nombreVoz: selectedVoice.name, ttsProvider }),
    })
    const data = await res.json()
    setGenerating(false)
    if (data.fragmentos) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      playCompletionSound()
      toast.success(`Audio generado para ${data.fragmentos.length} fragmentos`)
    } else {
      apiErrorToast(data.error || 'Error al generar audio')
    }
  }

  async function handleExportTexto() {
    const res = await fetch(`/api/veos-continuidad/export-texto?proyectoId=${proyecto.id}`)
    if (!res.ok) { const d = await res.json().catch(() => ({})); toast.error(d.error || 'Error al exportar'); return }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `narracion-${proyecto.id}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  function extractLeadingNumber(filename: string): number | null {
    const match = filename.match(/(\d+)/)
    return match ? parseInt(match[1], 10) : null
  }

  async function handleImportAudioFolder(files: FileList | null) {
    if (!files || !files.length) return
    const audioFiles = Array.from(files).filter(f => f.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac)$/i.test(f.name))
    if (!audioFiles.length) return toast.error('No se encontraron audios en la carpeta')

    const withNumbers = audioFiles
      .map(f => ({ file: f, num: extractLeadingNumber(f.name) }))
      .filter((x): x is { file: File; num: number } => x.num !== null)
    if (withNumbers.length !== audioFiles.length) {
      toast.error('Algunos archivos no tienen número en el nombre — nómbralos como 1.mp3, 2.mp3, etc.')
      return
    }

    const byNum = new Map(withNumbers.map(x => [x.num, x.file]))
    const matched = fragmentos.filter(f => byNum.has(f.index))
    if (!matched.length) {
      toast.error('Ningún archivo coincide con los números de fragmento de este proyecto')
      return
    }

    setUploadingAudio(true)
    setUploadProgress({ done: 0, total: matched.length })
    for (let i = 0; i < matched.length; i++) {
      const fragIndex = matched[i].index
      const fd = new FormData()
      fd.append('proyectoId', proyecto.id)
      fd.append('index', String(fragIndex))
      fd.append('audio', byNum.get(fragIndex)!)
      const res = await fetch('/api/veos-continuidad/importar-audio', { method: 'POST', body: fd })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        toast.error(`Error subiendo audio del fragmento ${fragIndex}: ${d.error}`)
        setUploadingAudio(false)
        setUploadProgress(null)
        return
      }
      setUploadProgress({ done: i + 1, total: matched.length })
    }
    setUploadingAudio(false)
    setUploadProgress(null)
    const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
    onUpdate(updated)
    const missing = fragmentos.length - matched.length
    toast.success(missing > 0 ? `${matched.length} audios importados — faltan ${missing} fragmento(s)` : `${matched.length} audios importados`)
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

  function togglePlay(idx: number, filename: string) {
    if (playingIdx === idx) { audioRef.current?.pause(); audioRef.current = null; setPlayingIdx(null); return }
    audioRef.current?.pause()
    const audio = new Audio(`/api/files/veos-audio?proyectoId=${proyecto.id}&filename=${filename}`)
    audioRef.current = audio
    setPlayingIdx(idx)
    audio.play()
    audio.onended = () => setPlayingIdx(null)
  }

  const filteredVoices = voices.filter(v =>
    v.name.toLowerCase().includes(voiceSearch.toLowerCase()) ||
    Object.values(v.labels || {}).some(l => l.toLowerCase().includes(voiceSearch.toLowerCase()))
  )
  const filteredExternoVoices = externoVoices.filter(v =>
    v.label.toLowerCase().includes(voiceSearch.toLowerCase()) || (v.lang ?? '').toLowerCase().includes(voiceSearch.toLowerCase())
  )

  if (!fragmentos.length) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Fragmentación requerida</p>
        <p className="text-sm" style={{ color: MUTED }}>Completa la fragmentación primero.</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>Voz y audio por fragmento</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>
            {fragmentos.filter(f => f.audioGenerado).length}/{fragmentos.length} audios generados
            {veoS?.nombreVoz && <> · Voz: {veoS.nombreVoz}</>}
          </p>
        </div>
        {hasAudio && (
          <button onClick={onNext}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
            style={{ background: AC, color: '#fff' }}>
            Continuar a Prompts <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Generar en otro programa (manual): exportar el texto, después subir los audios ya generados */}
      <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
        <div>
          <p className="font-bold text-sm" style={{ color: TXT }}>¿Preferís generar el audio a mano en otro programa?</p>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>
            Exportá el texto de todos los fragmentos numerados, generá el audio donde quieras, y subí los archivos acá — se emparejan por número (1.mp3, 2.mp3…).
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={handleExportTexto}
            className="flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
            style={{ borderColor: BORDER, color: TXT, background: 'rgba(240,244,255,0.04)' }}>
            <Download className="w-4 h-4" /> Exportar texto (.txt)
          </button>
          <button onClick={() => !uploadingAudio && audioFolderInputRef.current?.click()} disabled={uploadingAudio}
            className="flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
            {uploadingAudio ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploadingAudio ? `Subiendo ${uploadProgress?.done ?? 0}/${uploadProgress?.total ?? 0}…` : 'Subir audios de la carpeta'}
          </button>
        </div>
        <input ref={audioFolderInputRef} type="file" accept="audio/*" multiple
          // @ts-expect-error webkitdirectory is non-standard but widely supported for folder pickers
          webkitdirectory=""
          className="hidden" onChange={e => handleImportAudioFolder(e.target.files)} />
      </div>

      {/* TTS Provider + voice picker */}
      <div className="rounded-2xl border p-5 space-y-4" style={{ background: CARD, borderColor: BORDER }}>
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
                style={{ background: active ? 'rgba(43,122,255,0.08)' : 'rgba(240,244,255,0.02)', borderColor: active ? AC : BORDER }}>
                <p className="text-sm font-semibold mb-0.5" style={{ color: active ? AC : TXT }}>{opt.icon} {opt.label}</p>
                <p className="text-xs" style={{ color: MUTED }}>{opt.desc}</p>
              </button>
            )
          })}
        </div>

        {(ttsProvider === 'elevenlabs' ? voices.length === 0 : externoVoices.length === 0) ? (
          <button onClick={loadVoices} disabled={loadingVoices}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(43,122,255,0.08)', borderColor: 'rgba(43,122,255,0.35)', color: AC }}>
            {loadingVoices ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
            {loadingVoices ? 'Cargando...' : 'Cargar voces'}
          </button>
        ) : (
          <>
            <input placeholder="Buscar voz..." value={voiceSearch} onChange={e => setVoiceSearch(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border outline-none text-sm"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }} />
            <div className="max-h-56 overflow-y-auto space-y-0.5 rounded-xl border" style={{ borderColor: BORDER }}>
              {ttsProvider === 'externo' ? filteredExternoVoices.map(v => {
                const sel = selectedVoice?.voice_id === v.id
                const previewKey = `externo:${v.id}`
                return (
                  <div key={v.id} onClick={() => setSelectedVoice({ voice_id: v.id, name: v.label })}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition-all"
                    style={{ background: sel ? 'rgba(43,122,255,0.08)' : 'transparent' }}>
                    <span className="text-sm font-medium truncate" style={{ color: sel ? AC : TXT }}>{v.label}</span>
                    <button onClick={e => { e.stopPropagation(); previewExterno(v.id) }}
                      title="Escuchar muestra"
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all"
                      style={{ background: playingPreview === previewKey ? AC : 'rgba(240,244,255,0.06)', color: playingPreview === previewKey ? '#fff' : MUTED }}>
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              }) : filteredVoices.map(v => {
                const sel = selectedVoice?.voice_id === v.voice_id
                const isPreviewing = playingPreview === v.voice_id
                return (
                  <div key={v.voice_id} onClick={() => setSelectedVoice(v)}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition-all"
                    style={{ background: sel ? 'rgba(43,122,255,0.08)' : 'transparent' }}>
                    <span className="text-sm font-medium truncate" style={{ color: sel ? AC : TXT }}>{v.name}</span>
                    {v.preview_url && (
                      <button onClick={e => { e.stopPropagation(); playPreview(v) }}
                        title="Escuchar muestra"
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all"
                        style={{ background: isPreviewing ? AC : 'rgba(240,244,255,0.06)', color: isPreviewing ? '#fff' : MUTED }}>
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

      {selectedVoice && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl" style={{ background: 'rgba(43,122,255,0.07)', border: `1px solid rgba(43,122,255,0.15)` }}>
          <Mic className="w-4 h-4 shrink-0" style={{ color: AC }} />
          <span className="text-sm" style={{ color: TXT }}>Voz seleccionada: <strong>{selectedVoice.name}</strong></span>
        </div>
      )}

      <button onClick={generarAudio} disabled={generating || !selectedVoice}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
        style={{ background: AC, color: '#fff' }}>
        {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : hasAudio ? <RefreshCw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
        {generating ? `Generando ${fragmentos.length} audios...` : hasAudio ? 'Regenerar todos los audios' : `Generar ${fragmentos.length} audios`}
      </button>

      {/* Fragment list with playback */}
      <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
        {fragmentos.map(f => (
          <div key={f.index} className="rounded-xl border p-3 flex items-center gap-3" style={{ background: CARD, borderColor: BORDER }}>
            <span className="text-xs font-mono font-bold shrink-0" style={{ color: AC }}>#{f.index}</span>
            <p className="text-sm flex-1 truncate" style={{ color: TXT }}>{f.linea}</p>
            {f.audioGenerado && f.nombreArchivoAudio && (
              <button onClick={() => togglePlay(f.index, f.nombreArchivoAudio!)}
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all"
                style={{ background: playingIdx === f.index ? AC : 'rgba(240,244,255,0.06)', color: playingIdx === f.index ? '#fff' : MUTED }}>
                {playingIdx === f.index ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
