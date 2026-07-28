'use client'
import { useRef, useState, useMemo } from 'react'
import { Proyecto } from '@/types'
import { toast } from 'sonner'
import {
  Upload, Loader2, CheckCircle2, Play, Pause, Sparkles, Download,
  Maximize2, RefreshCw, Film, Mic, Package, FolderOutput, X,
} from 'lucide-react'
import { consumeNdjsonStream } from '@/lib/ndjson-stream'
import { playCompletionSound } from '@/lib/sound-alert'
import ExportProgressOverlay from '@/components/ExportProgressOverlay'
import { exportYouTubePack } from '@/lib/export-pack'
import AudioMixerPanel from '@/components/AudioMixerPanel'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

function extractLeadingNumber(filename: string): number | null {
  const match = filename.match(/(\d+)/)
  return match ? parseInt(match[1], 10) : null
}

// Simpler than the other VEO S-family editors — Drama has a single media source per plano (the
// imported clip, voice already baked in by Veo 3.1), not a separate narration track to
// double-buffer/sync against. Plain sequential playback via the video's own `onEnded`.
export default function PasoVeoSDramaEditorView({ proyecto, onUpdate }: Props) {
  const drama = proyecto.drama
  const fragmentos = useMemo(() => [...(drama?.fragmentos ?? [])].sort((a, b) => a.index - b.index), [drama])

  const [currentIdx, setCurrentIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportPercent, setExportPercent] = useState(0)
  const [exportStatus, setExportStatus] = useState('')
  const [exportingPack, setExportingPack] = useState(false)
  const [replacingIdx, setReplacingIdx] = useState<number | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const singleFileInputRef = useRef<HTMLInputElement>(null)
  const playerWrapRef = useRef<HTMLDivElement>(null)
  const exportAbortRef = useRef<AbortController | null>(null)

  const safeIdx = fragmentos.length ? Math.min(currentIdx, fragmentos.length - 1) : 0
  const current = fragmentos[safeIdx]
  const importedCount = fragmentos.filter(f => f.videoImportado).length
  const allImported = fragmentos.length > 0 && importedCount === fragmentos.length
  const videoGenerado = !!proyecto.paso4?.videoGenerado

  const videoUrl = (f?: typeof current) =>
    f?.videoImportado && f.nombreArchivoVideo && !f.videoEsImagen ? `/api/files/veos-video?proyectoId=${proyecto.id}&filename=${f.nombreArchivoVideo}` : ''
  const imageStandInUrl = (f?: typeof current) =>
    f?.videoImportado && f.nombreArchivoVideo && f.videoEsImagen ? `/api/files/veos-video?proyectoId=${proyecto.id}&filename=${f.nombreArchivoVideo}` : ''

  function seekToFragment(idx: number) {
    setCurrentIdx(idx)
    setPlaying(false)
  }

  function togglePlay() {
    const el = videoRef.current
    if (!el) return
    if (playing) { el.pause(); setPlaying(false); return }
    if (!current?.videoImportado) { toast.error('Este plano no tiene video importado todavía'); return }
    el.play().catch(() => {})
    setPlaying(true)
  }

  function onEnded() {
    if (safeIdx + 1 >= fragmentos.length) { setPlaying(false); return }
    setCurrentIdx(safeIdx + 1)
    // Autoplay continues once the new src loads — handled by autoPlay attribute + `playing` state.
  }

  function fullscreen() { playerWrapRef.current?.requestFullscreen?.() }

  async function handleFolderSelect(files: FileList | null) {
    if (!files || !files.length) return
    const mediaFiles = Array.from(files).filter(f => f.type.startsWith('video/') || f.type.startsWith('image/'))
    if (!mediaFiles.length) return toast.error('No se encontraron videos ni imágenes en la carpeta')

    const withNumbers = mediaFiles.map(f => ({ file: f, num: extractLeadingNumber(f.name) })).filter((x): x is { file: File; num: number } => x.num !== null)
    if (withNumbers.length !== mediaFiles.length) {
      toast.error('Algunos archivos no tienen número en el nombre — nómbralos como 1.mp4, 2.mp4, etc.')
      return
    }
    const byNum = new Map(withNumbers.map(x => [x.num, x.file]))
    const matched = fragmentos.filter(f => byNum.has(f.index))
    if (!matched.length) return toast.error('Ningún archivo coincide con los números de plano de este proyecto')

    setUploading(true)
    setUploadProgress({ done: 0, total: matched.length })
    for (let i = 0; i < matched.length; i++) {
      const fragIndex = matched[i].index
      const fd = new FormData()
      fd.append('proyectoId', proyecto.id)
      fd.append('index', String(fragIndex))
      fd.append('video', byNum.get(fragIndex)!)
      const res = await fetch('/api/veos-drama/importar-video', { method: 'POST', body: fd })
      if (!res.ok) {
        const d = await res.json()
        toast.error(`Error subiendo plano ${fragIndex}: ${d.error}`)
        setUploading(false)
        return
      }
      setUploadProgress({ done: i + 1, total: matched.length })
    }
    setUploading(false)
    setUploadProgress(null)
    const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
    onUpdate(updated)
    const missing = fragmentos.length - matched.length
    toast.success(missing > 0 ? `${matched.length} importados — faltan ${missing} plano(s)` : `${matched.length} videos importados y ordenados`)
  }

  async function handleSingleReplace(index: number, file: File) {
    setReplacingIdx(index)
    try {
      const fd = new FormData()
      fd.append('proyectoId', proyecto.id)
      fd.append('index', String(index))
      fd.append('video', file)
      const res = await fetch('/api/veos-drama/importar-video', { method: 'POST', body: fd })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success(`Video del plano ${index} actualizado`)
    } catch (e) { toast.error('Error al subir: ' + String(e)) }
    setReplacingIdx(null)
  }

  async function exportarVideo() {
    setExporting(true)
    setExportPercent(0)
    setExportStatus('Renderizando video localmente…')
    const controller = new AbortController()
    exportAbortRef.current = controller
    try {
      const res = await fetch('/api/veos-drama/exportar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id }),
        signal: controller.signal,
      })
      let filename: string | undefined
      let errMsg: string | undefined
      let wasCancelled = false
      await consumeNdjsonStream(res, (ev) => {
        if (ev.type === 'progress') {
          if (typeof ev.percent === 'number') setExportPercent(ev.percent)
          if (ev.fragment && ev.totalFragments) setExportStatus(`Plano ${ev.fragment}/${ev.totalFragments}…`)
        } else if (ev.type === 'done') {
          filename = ev.filename as string
        } else if (ev.type === 'error') {
          errMsg = ev.error as string
        } else if (ev.type === 'cancelled') {
          wasCancelled = true
        }
      })
      if (filename) {
        setExportPercent(100)
        const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
        onUpdate(updated)
        playCompletionSound()
        toast.success('Video exportado')
      } else if (wasCancelled) {
        toast('Exportación cancelada')
      } else {
        toast.error(errMsg || 'Error al exportar')
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') toast('Exportación cancelada')
      else toast.error('Error al exportar: ' + String(e))
    } finally {
      exportAbortRef.current = null
      setExporting(false)
    }
  }

  function cancelarExport() { exportAbortRef.current?.abort() }

  async function handleExportYouTubePack() {
    setExportingPack(true)
    try {
      const { folder, filesWritten } = await exportYouTubePack(proyecto, status => toast.loading(status, { id: 'yt-pack' }))
      toast.success(`${filesWritten} archivo(s) guardados en ${folder}`, { id: 'yt-pack' })
    } catch (e) {
      toast.error(String(e), { id: 'yt-pack' })
    }
    setExportingPack(false)
  }

  if (!fragmentos.length) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Planos requeridos</p>
        <p className="text-sm" style={{ color: MUTED }}>Completa la división en planos y los prompts primero.</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <ExportProgressOverlay open={exporting} percent={exportPercent} status={exportStatus} />
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <Film className="w-4 h-4" style={{ color: AC }} />
            <h2 className="font-bold text-base" style={{ color: TXT }}>Editor Drama</h2>
          </div>
          <p className="text-xs font-mono" style={{ color: MUTED }}>
            {fragmentos.length} planos · {importedCount}/{fragmentos.length} videos importados · voz incluida en cada clip (Veo 3.1)
          </p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <a href={`/api/veos-drama/export-texto?proyectoId=${proyecto.id}`} download
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <Package className="w-3.5 h-3.5" /> Prompts .txt
          </a>
          {videoGenerado && (
            <>
              <a href={`/api/files/video?proyectoId=${proyecto.id}`} download={`${proyecto.nombre}.mp4`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
                style={{ background: 'rgba(34,197,94,0.12)', color: '#22c55e' }}>
                <Download className="w-3.5 h-3.5" /> Descargar
              </a>
              <button onClick={handleExportYouTubePack} disabled={exportingPack}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
                {exportingPack ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderOutput className="w-3.5 h-3.5" />}
                {exportingPack ? 'Exportando…' : 'Pack YouTube'}
              </button>
            </>
          )}
          {exporting && (
            <button onClick={cancelarExport}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
              style={{ borderColor: 'rgba(239,68,68,0.35)', color: '#ef4444', background: 'rgba(239,68,68,0.08)' }}>
              <X className="w-3.5 h-3.5" /> Cancelar
            </button>
          )}
          <button onClick={exportarVideo} disabled={exporting || !allImported}
            className="flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {exporting ? 'Exportando…' : videoGenerado ? 'Re-exportar' : 'Exportar video'}
          </button>
        </div>
      </div>

      <div className="flex gap-4 items-start" style={{ maxHeight: 'calc(100vh - 300px)', overflowY: 'auto' }}>
        <div className="w-72 shrink-0 space-y-3">
          <AudioMixerPanel proyecto={proyecto} onUpdate={onUpdate} showVozVolume={false}
            onRecursosVolume={v => { if (videoRef.current) videoRef.current.volume = Math.min(1, Math.max(0, v)) }} />
          <div className="rounded-xl border overflow-hidden" style={{ borderColor: BORDER }}>
            <div className="p-3 space-y-2" style={{ background: 'rgba(240,244,255,0.02)' }}>
              <p className="text-xs font-semibold flex items-center gap-1.5" style={{ color: TXT }}>
                {current?.tipoBeat === 'dialogo' ? <Mic className="w-3.5 h-3.5" style={{ color: '#22c55e' }} /> : <Film className="w-3.5 h-3.5" style={{ color: MUTED }} />}
                Plano #{current?.index}
              </p>
              <p className="text-xs leading-relaxed" style={{ color: MUTED }}>
                {current?.tipoBeat === 'dialogo' && <strong>{current.personajeHabla}: </strong>}
                {current?.linea}
              </p>
              <p className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.25)' }}>{current?.escena}</p>
            </div>
            <div className="p-3 border-t space-y-2" style={{ borderColor: BORDER }}>
              <button onClick={() => !replacingIdx && singleFileInputRef.current?.click()} disabled={replacingIdx === current?.index}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                style={{ borderColor: BORDER, color: MUTED }}>
                {replacingIdx === current?.index ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                {current?.videoImportado ? 'Reemplazar este video' : 'Subir video para este plano'}
              </button>
              <input ref={singleFileInputRef} type="file" accept="video/*,image/*" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f && current) handleSingleReplace(current.index, f); e.target.value = '' }} />
            </div>
          </div>

          <div className="rounded-xl border p-4 space-y-2" style={{ background: CARD, borderColor: BORDER }}>
            <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Cargar todos los videos</p>
            <div
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); handleFolderSelect(e.dataTransfer.files) }}
              onClick={() => !uploading && fileInputRef.current?.click()}
              className="rounded-lg border border-dashed flex flex-col items-center gap-2 px-3 py-4 text-center cursor-pointer transition-all hover:opacity-80"
              style={{ borderColor: 'rgba(43,122,255,0.3)', background: 'rgba(43,122,255,0.04)' }}>
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" style={{ color: AC }} /> : <Upload className="w-4 h-4" style={{ color: AC }} />}
              <p className="text-xs font-medium" style={{ color: TXT }}>
                {uploading ? `Subiendo ${uploadProgress?.done ?? 0}/${uploadProgress?.total ?? 0}…` : 'Selecciona la carpeta con los videos numerados'}
              </p>
              <p className="text-[10px]" style={{ color: MUTED }}>1.mp4, 2.mp4… generados en Veo 3.1 (ya traen la voz adentro)</p>
            </div>
            <input ref={fileInputRef} type="file" accept="video/*,image/*" multiple
              // @ts-expect-error webkitdirectory is non-standard but widely supported for folder pickers
              webkitdirectory=""
              className="hidden"
              onChange={e => { handleFolderSelect(e.target.files); e.target.value = '' }} />
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div ref={playerWrapRef} className="group relative rounded-2xl overflow-hidden bg-black mx-auto"
            style={{ aspectRatio: proyecto.aspectRatio === '16:9' ? '16/9' : '9/16', maxHeight: '46vh', width: '100%', maxWidth: proyecto.aspectRatio === '16:9' ? 'calc(46vh * 16 / 9)' : 'calc(46vh * 9 / 16)' }}>
            {current?.videoImportado && !current?.videoEsImagen ? (
              <video ref={videoRef} key={current.nombreArchivoVideo} src={videoUrl(current)} playsInline autoPlay={playing}
                onEnded={onEnded} className="absolute inset-0 w-full h-full object-contain" />
            ) : current?.videoImportado && current?.videoEsImagen ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageStandInUrl(current)} alt="" className="absolute inset-0 w-full h-full object-contain" />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2" style={{ color: 'rgba(240,244,255,0.2)' }}>
                <Film className="w-8 h-8" />
                <p className="text-xs">Sin video importado</p>
              </div>
            )}
            <button onClick={togglePlay} className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 3 }}>
              <div className="w-14 h-14 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: 'rgba(0,0,0,0.65)' }}>
                {playing ? <Pause className="w-6 h-6 text-white" /> : <Play className="w-6 h-6 text-white ml-0.5" />}
              </div>
            </button>
            <div className="absolute bottom-3 left-3 text-xs font-mono px-2 py-0.5 rounded" style={{ background: 'rgba(0,0,0,0.6)', color: 'rgba(255,255,255,0.6)', zIndex: 3 }}>
              Plano {safeIdx + 1}/{fragmentos.length}
            </div>
            <button onClick={fullscreen} className="absolute bottom-3 right-3 p-1.5 rounded-lg opacity-0 group-hover:opacity-80 hover:opacity-100 transition-opacity" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff', zIndex: 3 }} title="Pantalla completa">
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: MUTED }}>Planos</p>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {fragmentos.map((f, i) => {
            const isActive = safeIdx === i
            return (
              <div key={f.index} onClick={() => seekToFragment(i)}
                className="relative shrink-0 rounded-lg overflow-hidden border-2 cursor-pointer transition-all flex items-center justify-center"
                style={{ width: 64, height: 44, borderColor: isActive ? AC : f.videoImportado ? 'rgba(34,197,94,0.25)' : 'rgba(240,244,255,0.1)', background: '#15151f' }}>
                <span className="text-white text-[10px] font-bold">{i + 1}</span>
                {f.videoImportado ? (
                  <CheckCircle2 className="absolute top-0.5 left-0.5 w-3 h-3" style={{ color: '#22c55e' }} />
                ) : (
                  <span className="absolute top-0.5 left-0.5 text-[7px] px-1 rounded" style={{ background: 'rgba(245,158,11,0.85)', color: '#000' }}>falta</span>
                )}
              </div>
            )
          })}
        </div>
        {!allImported && (
          <p className="text-xs" style={{ color: 'rgba(240,244,255,0.25)' }}>Faltan {fragmentos.length - importedCount} video(s) por importar antes de poder exportar.</p>
        )}
      </div>
    </div>
  )
}
