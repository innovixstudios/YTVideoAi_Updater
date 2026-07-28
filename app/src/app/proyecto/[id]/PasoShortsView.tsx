'use client'
import { useState, useRef, useEffect } from 'react'
import { Proyecto, ShortCandidato, VeoSData } from '@/types'
import { toast } from 'sonner'
import { Sparkles, Loader2, Play, Square, Download, RefreshCw, Scissors, Clapperboard } from 'lucide-react'
import TrailerPanel from './TrailerPanel'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

function getVeosData(proyecto: Proyecto): VeoSData | undefined {
  return proyecto.modo === 'veoS' ? proyecto.veoS
    : proyecto.modo === 'variable' ? proyecto.veoSVariable
      : proyecto.modo === 'continuidad' ? proyecto.continuidad
        : proyecto.modo === 'drama' ? proyecto.drama
          : undefined
}

export default function PasoShortsView({ proyecto, onUpdate }: Props) {
  const [tab, setTab] = useState<'shorts' | 'trailer'>('shorts')
  const [analizando, setAnalizando] = useState(false)
  const [cantidad, setCantidad] = useState(5)
  const [exportingId, setExportingId] = useState<string | null>(null)
  const [previewingId, setPreviewingId] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  // Sequential playback queue for the currently-previewing candidato — VEO S family: one entry
  // per fragment (its own video muted + its narration audio, advanced together). Clásico: not
  // used, handled separately below via a single continuous audio + shot timer.
  const queueRef = useRef<{ video: string; audio: string }[]>([])
  const queueIdxRef = useRef(0)
  const [shotIdx, setShotIdx] = useState(0)
  const shotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const candidatos = proyecto.shortsCandidatos ?? []
  const veosData = getVeosData(proyecto)
  const isClasico = !veosData

  async function analizar() {
    setAnalizando(true)
    const res = await fetch('/api/shorts/analizar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, count: cantidad }),
    })
    const data = await res.json()
    setAnalizando(false)
    if (data.candidatos) {
      onUpdate({ ...proyecto, shortsCandidatos: data.candidatos })
      toast.success(`${data.candidatos.length} candidatos encontrados`)
    } else {
      toast.error(data.error || 'Error al analizar')
    }
  }

  async function exportar(c: ShortCandidato) {
    setExportingId(c.id)
    const res = await fetch('/api/shorts/exportar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, candidatoId: c.id }),
    })
    const data = await res.json()
    setExportingId(null)
    if (data.nombreArchivo) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success('Short exportado — ya lo podés descargar')
    } else {
      toast.error(data.error || 'Error al exportar')
    }
  }

  function download(c: ShortCandidato) {
    if (!c.nombreArchivo) return
    const a = document.createElement('a')
    a.href = `/api/files/short?proyectoId=${proyecto.id}&filename=${c.nombreArchivo}`
    a.download = c.nombreArchivo
    a.click()
  }

  function stopPreview() {
    videoRef.current?.pause()
    audioRef.current?.pause()
    if (shotTimerRef.current) { clearTimeout(shotTimerRef.current); shotTimerRef.current = null }
    queueRef.current = []
    queueIdxRef.current = 0
    setPreviewingId(null)
  }

  useEffect(() => stopPreview, [])

  function playVeosQueueStep() {
    const q = queueRef.current
    const i = queueIdxRef.current
    if (i >= q.length) { stopPreview(); return }
    const item = q[i]
    queueIdxRef.current = i + 1
    if (videoRef.current) { videoRef.current.src = item.video; videoRef.current.muted = true; videoRef.current.play() }
    if (audioRef.current) { audioRef.current.src = item.audio; audioRef.current.play() }
  }

  function previewVeos(c: ShortCandidato) {
    if (!veosData) return
    const frags = veosData.fragmentos
      .filter(f => f.index >= c.startIndex && f.index <= c.endIndex && f.videoImportado && f.audioGenerado)
      .sort((a, b) => a.index - b.index)
    if (!frags.length) return toast.error('Este rango todavía no tiene video/audio generado')
    queueRef.current = frags.map(f => ({
      video: `/api/files/veos-video?proyectoId=${proyecto.id}&filename=${f.nombreArchivoVideo}`,
      audio: `/api/files/veos-audio?proyectoId=${proyecto.id}&filename=${f.nombreArchivoAudio}`,
    }))
    queueIdxRef.current = 0
    setPreviewingId(c.id)
    // Narration audio drives the pace — video just follows along muted for context.
    setTimeout(playVeosQueueStep, 0)
  }

  function previewClasico(c: ShortCandidato) {
    const shots = (proyecto.paso2?.imagenesVisuales ?? [])
      .filter(s => s.index >= c.startIndex && s.index <= c.endIndex && s.imagenGenerada)
      .sort((a, b) => a.index - b.index)
    if (!shots.length || !proyecto.paso3?.nombreArchivo) return toast.error('Este rango todavía no tiene planos/audio generados')
    setPreviewingId(c.id)
    setShotIdx(0)
    const inicio = shots[0].inicioSeg
    if (audioRef.current) {
      audioRef.current.src = `/api/files/audio?proyectoId=${proyecto.id}`
      audioRef.current.currentTime = inicio
      audioRef.current.play()
    }
    let i = 0
    const advance = () => {
      if (i >= shots.length) { stopPreview(); return }
      setShotIdx(i)
      const dur = Math.max(0.1, shots[i].finSeg - shots[i].inicioSeg)
      i++
      shotTimerRef.current = setTimeout(advance, dur * 1000)
    }
    advance()
  }

  function togglePreview(c: ShortCandidato) {
    if (previewingId === c.id) { stopPreview(); return }
    stopPreview()
    if (isClasico) previewClasico(c)
    else previewVeos(c)
  }

  const previewShots = (proyecto.paso2?.imagenesVisuales ?? []).filter(s => {
    const c = candidatos.find(cc => cc.id === previewingId)
    return c && s.index >= c.startIndex && s.index <= c.endIndex && s.imagenGenerada
  }).sort((a, b) => a.index - b.index)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <button onClick={() => setTab('shorts')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all"
          style={{ background: tab === 'shorts' ? AC : 'rgba(240,244,255,0.04)', color: tab === 'shorts' ? '#fff' : MUTED }}>
          <Scissors className="w-3.5 h-3.5" /> Shorts
        </button>
        <button onClick={() => setTab('trailer')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all"
          style={{ background: tab === 'trailer' ? AC : 'rgba(240,244,255,0.04)', color: tab === 'trailer' ? '#fff' : MUTED }}>
          <Clapperboard className="w-3.5 h-3.5" /> Trailer
        </button>
      </div>

      {tab === 'trailer' ? <TrailerPanel proyecto={proyecto} onUpdate={onUpdate} /> : <>
      <div>
        <h2 className="font-bold text-base" style={{ color: TXT }}>Shorts</h2>
        <p className="text-xs mt-0.5" style={{ color: MUTED }}>
          La IA elige los mejores momentos del video ya hecho para convertirlos en shorts/reels — no se genera nada nuevo,
          solo se reusan los fragmentos/planos que ya tenés.
        </p>
      </div>

      {!candidatos.length ? (
        <div className="rounded-2xl border p-8 text-center space-y-3" style={{ background: CARD, borderColor: BORDER }}>
          <Scissors className="w-6 h-6 mx-auto" style={{ color: AC }} />
          <p className="text-sm" style={{ color: MUTED }}>Todavía no se analizó este proyecto para shorts.</p>
          <div className="flex items-center justify-center gap-2">
            <label className="text-xs" style={{ color: MUTED }}>Cantidad:</label>
            <select value={cantidad} onChange={e => setCantidad(Number(e.target.value))}
              className="h-9 px-2 rounded-lg border text-sm outline-none"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
              {[3, 5, 8, 10, 15].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <button onClick={analizar} disabled={analizando}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {analizando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {analizando ? 'Analizando...' : 'Analizar'}
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <select value={cantidad} onChange={e => setCantidad(Number(e.target.value))}
              className="h-8 px-2 rounded-lg border text-sm outline-none"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
              {[3, 5, 8, 10, 15].map(n => <option key={n} value={n}>{n} shorts</option>)}
            </select>
            <button onClick={analizar} disabled={analizando}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80 disabled:opacity-40"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
              <RefreshCw className={`w-3.5 h-3.5 ${analizando ? 'animate-spin' : ''}`} />
              Volver a analizar
            </button>
          </div>

          <div className="space-y-3">
            {candidatos.map(c => {
              const isPreviewing = previewingId === c.id
              const isExporting = exportingId === c.id
              return (
                <div key={c.id} className="rounded-2xl border p-4 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold" style={{ color: TXT }}>{c.titulo}</p>
                      <p className="text-xs mt-0.5" style={{ color: MUTED }}>{c.razon}</p>
                      <p className="text-[10px] font-mono mt-1" style={{ color: 'rgba(240,244,255,0.25)' }}>
                        Fragmentos #{c.startIndex}–#{c.endIndex}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => togglePreview(c)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center transition-all"
                        style={{ background: isPreviewing ? AC : 'rgba(240,244,255,0.06)', color: isPreviewing ? '#fff' : MUTED }}
                        title={isPreviewing ? 'Detener' : 'Previsualizar'}>
                        {isPreviewing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      {c.exportado ? (
                        <button onClick={() => download(c)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-all hover:opacity-80"
                          style={{ borderColor: 'rgba(34,197,94,0.3)', color: '#22c55e' }}>
                          <Download className="w-3.5 h-3.5" /> Descargar
                        </button>
                      ) : (
                        <button onClick={() => exportar(c)} disabled={isExporting}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40"
                          style={{ background: AC, color: '#fff' }}>
                          {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5" />}
                          {isExporting ? 'Exportando...' : 'Exportar'}
                        </button>
                      )}
                    </div>
                  </div>

                  {isPreviewing && (
                    <div className="rounded-xl overflow-hidden border" style={{ borderColor: BORDER, maxWidth: 220, aspectRatio: '9/16', background: '#000' }}>
                      {isClasico ? (
                        previewShots[shotIdx]?.nombreArchivo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/files/image?proyectoId=${proyecto.id}&filename=${previewShots[shotIdx].nombreArchivo}`}
                            alt="" className="w-full h-full object-contain" />
                        ) : null
                      ) : (
                        <video ref={videoRef} className="w-full h-full object-contain" onEnded={playVeosQueueStep} />
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

      <audio ref={audioRef} className="hidden" onEnded={() => { if (!isClasico) { /* driven by video's onEnded pairing above */ } }} />
      </>}
    </div>
  )
}
