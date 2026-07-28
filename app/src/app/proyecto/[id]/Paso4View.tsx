'use client'
import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { Proyecto, MotionEffect, TransitionType, ColorGrade, EditorClip, ImagenVisual } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { Play, Pause, Download, Sparkles, Film, Subtitles, Shuffle, ChevronDown, Layers, Loader2, Maximize2, Upload, ImagePlus, Trash2, FolderOpen, Undo2, Redo2, RefreshCw, FileText, FolderOutput, X } from 'lucide-react'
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

// Pixel gap between consecutive timeline thumbnails — MUST match the actual rendered width of
// the insertZone spacer divs between thumbnails (their default, non-hover width). Position math
// (shotLefts/waveform) and the real DOM layout used two different values here before (4 vs 8px),
// so the playhead/waveform drifted further out of sync with the actual thumbnail it was cutting
// on the more shots there were — compounding to hundreds of px off by the end of a 100+ shot timeline.
const TIMELINE_GAP_PX = 8

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

// Screen time for a shot: its speaking duration PLUS the silence until the next shot starts.
// Using finSeg-inicioSeg alone drops that gap, so consecutive shots packed edge-to-edge drift
// further and further out of sync with the real audio the more pauses accumulate.
function screenDuracion(img: ImagenVisual, next?: ImagenVisual): number {
  const raw = next && next.inicioSeg > img.inicioSeg ? next.inicioSeg - img.inicioSeg : img.finSeg - img.inicioSeg
  return Math.round(raw * 10) / 10
}

const MOTION_OPTIONS: { value: MotionEffect; label: string }[] = [
  { value: 'none', label: 'Estático' },
  { value: 'zoom-in', label: 'Zoom in' },
  { value: 'zoom-out', label: 'Zoom out' },
  { value: 'pan-left', label: 'Pan ←' },
  { value: 'pan-right', label: 'Pan →' },
  { value: 'ken-burns', label: 'Ken Burns' },
  { value: 'parallax', label: '✨ Parallax' },
]

const TRANSITION_OPTIONS: { value: TransitionType; label: string }[] = [
  { value: 'cut', label: 'Corte' },
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'zoom-blur', label: 'Zoom blur' },
]

const COLOR_OPTIONS: { value: ColorGrade; label: string }[] = [
  { value: 'none', label: 'Original' },
  { value: 'cinematic', label: '🎬 Cinemático' },
  { value: 'warm', label: '🌅 Cálido' },
  { value: 'cool', label: '🌊 Frío' },
  { value: 'bw', label: '⚫ B&N' },
  { value: 'vintage', label: '📷 Vintage' },
]

const COLOR_FILTERS: Record<ColorGrade, string> = {
  none: '',
  cinematic: 'contrast(1.12) saturate(0.82) brightness(0.93)',
  warm: 'sepia(0.22) saturate(1.25) brightness(1.04) hue-rotate(-5deg)',
  cool: 'saturate(0.85) brightness(1.04) hue-rotate(185deg)',
  bw: 'grayscale(1) contrast(1.15)',
  vintage: 'sepia(0.45) contrast(1.08) brightness(0.92) saturate(0.75)',
}

const RANDOM_MOTIONS: MotionEffect[] = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'ken-burns']
function randomMotion(): MotionEffect { return RANDOM_MOTIONS[Math.floor(Math.random() * RANDOM_MOTIONS.length)] }

function drawImageFit(
  ctx: CanvasRenderingContext2D, img: HTMLImageElement, cw: number, ch: number,
  progress: number, motion: MotionEffect,
  depthEl?: HTMLImageElement | null, offscreen?: HTMLCanvasElement | null,
) {
  const baseScale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight) * 1.10
  const iw = img.naturalWidth * baseScale
  const ih = img.naturalHeight * baseScale
  const bx = (cw - iw) / 2
  const by = (ch - ih) / 2
  const ZOOM = 0.07
  const PAN = 0.035

  if (motion === 'parallax') {
    const angle = progress * Math.PI * 2
    const mx = Math.sin(angle) * iw * 0.035
    const my = Math.sin(angle * 0.618) * ih * 0.02
    if (depthEl?.complete && depthEl.naturalWidth && offscreen) {
      ctx.drawImage(img, bx - mx * 0.25, by - my * 0.25, iw, ih)
      offscreen.width = cw; offscreen.height = ch
      const oCtx = offscreen.getContext('2d')!
      oCtx.clearRect(0, 0, cw, ch)
      oCtx.drawImage(img, bx + mx, by + my, iw, ih)
      oCtx.globalCompositeOperation = 'destination-in'
      oCtx.drawImage(depthEl, 0, 0, cw, ch)
      oCtx.globalCompositeOperation = 'source-over'
      ctx.drawImage(offscreen, 0, 0)
    } else {
      ctx.save()
      ctx.translate(cw / 2 + mx, ch / 2 + my * 0.5)
      ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih)
      ctx.restore()
    }
    return
  }

  let zoom = 1, px = 0, py = 0
  switch (motion) {
    case 'zoom-in':  zoom = 1 + ZOOM * progress; break
    case 'zoom-out': zoom = 1 + ZOOM * (1 - progress); break
    case 'pan-left':  zoom = 1 + ZOOM * 0.4; px = PAN * cw * (0.5 - progress); break
    case 'pan-right': zoom = 1 + ZOOM * 0.4; px = PAN * cw * (progress - 0.5); break
    case 'ken-burns':
      zoom = 1 + ZOOM * progress
      px = PAN * cw * (progress - 0.5) * 0.6
      py = PAN * ch * (0.3 - progress * 0.6) * 0.5
      break
    default:
      ctx.drawImage(img, bx, by, iw, ih)
      return
  }
  ctx.save()
  ctx.translate(cw / 2 + px, ch / 2 + py)
  ctx.scale(zoom, zoom)
  ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih)
  ctx.restore()
}

function applyColorGrade(ctx: CanvasRenderingContext2D, grade: ColorGrade) { ctx.filter = COLOR_FILTERS[grade] || '' }

function drawSubtitle(ctx: CanvasRenderingContext2D, text: string, cw: number, ch: number) {
  const maxW = cw * 0.85
  const fontSize = Math.round(cw * 0.028)
  ctx.font = `bold ${fontSize}px Arial, sans-serif`
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const test = line ? line + ' ' + word : word
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = word }
    else line = test
  }
  if (line) lines.push(line)
  const lineH = fontSize * 1.3
  const totalH = lines.length * lineH
  const yBase = ch - Math.round(ch * 0.06)
  lines.forEach((l, i) => {
    const y = yBase - (lines.length - 1 - i) * lineH
    ctx.lineWidth = Math.round(fontSize * 0.14)
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.filter = ''
    ctx.strokeText(l, cw / 2, y)
    ctx.fillStyle = 'white'; ctx.fillText(l, cw / 2, y)
  })
  void totalH
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className="text-xs px-2.5 py-1 rounded-full border transition-all"
      style={{
        background: active ? 'rgba(43,122,255,0.1)' : 'transparent',
        borderColor: active ? AC : BORDER,
        color: active ? AC : MUTED,
      }}>
      {children}
    </button>
  )
}

export default function Paso4View({ proyecto, onUpdate }: Props) {
  const transcriptSegs = proyecto.paso3?.transcriptSegments ?? []
  const durBase = proyecto.paso2?.duracionPorImagen || 4

  const clipCounter = useRef(0)
  const newClipId = () => `clip-new-${(clipCounter.current++).toString(36)}`

  // clips = single source of truth for the editor timeline (array order = playback order)
  const [clips, setClips] = useState<EditorClip[]>(() => {
    const saved = proyecto.paso4?.timeline
    if (saved?.length) {
      // Keep the user's edits (order, duration, effects) but refresh which image file each
      // clip actually points to — otherwise a re-generated image (same filename, new content
      // on disk) stays invisible because the saved snapshot never re-syncs from paso2.
      const byIndex = new Map((proyecto.paso2?.imagenesVisuales ?? []).map(img => [img.index, img]))
      const refreshed = saved.map(c => {
        if (c.src !== 'image' || c.origIndex == null) return { ...c }
        const fresh = byIndex.get(c.origIndex)
        if (!fresh?.nombreArchivo) return { ...c }
        return { ...c, filename: fresh.nombreArchivo, depthMapFile: fresh.depthMapFile, linea: fresh.linea || fresh.descripcion }
      })

      // The saved timeline is only a SNAPSHOT taken whenever it was first created — shots
      // generated/regenerated afterward (e.g. re-running the visual script on more of the
      // project) never get added to it, so the editor gets stuck showing a stale, shorter
      // timeline forever. Append any generated image not already present, then resort by
      // origIndex so the whole timeline matches the shot order again.
      const savedIndices = new Set(refreshed.filter(c => c.origIndex != null).map(c => c.origIndex))
      const missing = (proyecto.paso2?.imagenesVisuales ?? [])
        .filter(img => img.imagenGenerada && img.nombreArchivo && !savedIndices.has(img.index))
        .sort((a, b) => a.index - b.index)
      if (!missing.length) return refreshed

      const sortedImages = [...(proyecto.paso2?.imagenesVisuales ?? [])].sort((a, b) => a.index - b.index)
      const nextByIndex = new Map(sortedImages.map((img, i) => [img.index, sortedImages[i + 1]]))
      const newClips = missing.map(img => ({
        id: `clip-img-${img.index}`,
        src: 'image' as const,
        filename: img.nombreArchivo!,
        duracion: img.finSeg > img.inicioSeg ? screenDuracion(img, nextByIndex.get(img.index)) : durBase,
        motion: randomMotion(),
        transition: 'crossfade' as TransitionType,
        colorGrade: 'cinematic' as ColorGrade,
        depthMapFile: img.depthMapFile,
        linea: img.linea || img.descripcion,
        origIndex: img.index,
      }))
      return [...refreshed, ...newClips].sort((a, b) => {
        const ai = a.origIndex ?? Number.POSITIVE_INFINITY
        const bi = b.origIndex ?? Number.POSITIVE_INFINITY
        return ai - bi
      })
    }
    const sorted = (proyecto.paso2?.imagenesVisuales ?? [])
      .filter(i => i.imagenGenerada && i.nombreArchivo)
      .sort((a, b) => a.index - b.index)
    return sorted.map((img, i) => ({
      id: `clip-img-${img.index}`,
      src: 'image' as const,
      filename: img.nombreArchivo!,
      duracion: img.finSeg > img.inicioSeg ? screenDuracion(img, sorted[i + 1]) : durBase,
      motion: randomMotion(),
      transition: 'crossfade' as TransitionType,
      colorGrade: 'cinematic' as ColorGrade,
      depthMapFile: img.depthMapFile,
      linea: img.linea || img.descripcion,
      origIndex: img.index,
    }))
  })

  // Undo / redo history of clip snapshots
  const [history, setHistory] = useState<EditorClip[][]>([])
  const [future, setFuture] = useState<EditorClip[][]>([])
  const clipsRef = useRef(clips)
  useEffect(() => { clipsRef.current = clips })

  // Commit a change with undo support. `next` may be array or updater.
  function commitClips(next: EditorClip[] | ((prev: EditorClip[]) => EditorClip[])) {
    const resolved = typeof next === 'function' ? (next as (p: EditorClip[]) => EditorClip[])(clipsRef.current) : next
    setHistory(h => [...h, clipsRef.current].slice(-60))
    setFuture([])
    setClips(resolved)
  }
  function undo() {
    setHistory(h => {
      if (!h.length) return h
      const prev = h[h.length - 1]
      setFuture(f => [clipsRef.current, ...f].slice(0, 60))
      setClips(prev)
      return h.slice(0, -1)
    })
  }
  function redo() {
    setFuture(f => {
      if (!f.length) return f
      const nxt = f[0]
      setHistory(h => [...h, clipsRef.current].slice(-60))
      setClips(nxt)
      return f.slice(1)
    })
  }

  // Regenerated images keep the same filename (overwritten on disk), so the browser's HTTP
  // cache (max-age=3600 on that URL) would otherwise keep serving the old bytes — bust it
  // with the project's actualizadoEn, which changes every time an image gets re-generated.
  const cacheBust = proyecto.actualizadoEn ? `&v=${encodeURIComponent(proyecto.actualizadoEn)}` : ''
  const clipUrl = useCallback((c: EditorClip) =>
    c.src === 'recurso'
      ? `/api/files/recurso?proyectoId=${proyecto.id}&filename=${encodeURIComponent(c.filename)}`
      : `/api/files/image?proyectoId=${proyecto.id}&filename=${c.filename}${cacheBust}`,
  [proyecto.id, cacheBust])

  const [currentFrame, setCurrentFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [audioDuration, setAudioDuration] = useState(0)
  const [showSubs, setShowSubs] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [exportPercent, setExportPercent] = useState(0)
  const [exportingPack, setExportingPack] = useState(false)
  const [videoReady, setVideoReady] = useState(!!proyecto.paso4?.videoGenerado)
  const [showLightbox, setShowLightbox] = useState(false)
  const [exportingZip, setExportingZip] = useState(false)
  const [expandedShot, setExpandedShot] = useState<number | null>(0)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const pendingSeekRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)
  const waveformRef = useRef<HTMLCanvasElement>(null)
  const waveformDataRef = useRef<{ samples: Float32Array; duration: number } | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map())
  const depthCacheRef = useRef<Map<string, HTMLImageElement>>(new Map())
  const offscreenRef = useRef<HTMLCanvasElement | null>(null)
  const [generatingDepth, setGeneratingDepth] = useState<number | null>(null)
  const [waveformReady, setWaveformReady] = useState(false)
  const [timelineZoom, setTimelineZoom] = useState(1)
  const [timelineContainerWidth, setTimelineContainerWidth] = useState(0)
  const timelineContainerRef = useRef<HTMLDivElement>(null)

  // Recursos (user-uploaded media library)
  const [recursos, setRecursos] = useState<string[]>([])
  const [recursosOpen, setRecursosOpen] = useState(true)
  const [uploadingRecurso, setUploadingRecurso] = useState(false)
  const [dragOverShot, setDragOverShot] = useState<number | null>(null)
  const [insertAt, setInsertAt] = useState<number | null>(null)
  const resizeRef = useRef<{ pos: number; startX: number; startDur: number; snapshot: EditorClip[]; moved: boolean } | null>(null)
  const recursoFileRef = useRef<HTMLInputElement>(null)
  const exportAbortRef = useRef<AbortController | null>(null)
  const renderFrameRef = useRef<((t: number) => void) | null>(null)
  const currentTimeRef = useRef(0)
  useEffect(() => { currentTimeRef.current = currentTime })

  useEffect(() => {
    const el = timelineContainerRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setTimelineContainerWidth(entry.contentRect.width))
    ro.observe(el)
    setTimelineContainerWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const audioUrl = `/api/files/audio?proyectoId=${proyecto.id}&t=1`
  const videoUrl = `/api/files/video?proyectoId=${proyecto.id}&t=${Date.now()}`

  useEffect(() => {
    clips.forEach((clip) => {
      // Keyed by the resolved URL (includes the cache-bust version), not just clip.id — otherwise
      // a re-generated image (same filename, new content) never reloads within the same editor session.
      const url = clipUrl(clip)
      const cached = imgCacheRef.current.get(clip.id)
      if (!cached || cached.dataset.srcUrl !== url) {
        const el = new Image()
        el.dataset.srcUrl = url
        el.onload = () => renderFrameRef.current?.(currentTimeRef.current)
        el.src = url
        imgCacheRef.current.set(clip.id, el)
      }
      if (clip.depthMapFile && !depthCacheRef.current.has(clip.depthMapFile)) {
        const el = new Image()
        el.src = `/api/files/image?proyectoId=${proyecto.id}&filename=${clip.depthMapFile}`
        depthCacheRef.current.set(clip.depthMapFile, el)
      }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips, proyecto.id, clipUrl])

  // Persist timeline to backend (debounced) so edits survive reload
  const didMountPersist = useRef(false)
  useEffect(() => {
    if (!didMountPersist.current) { didMountPersist.current = true; return }
    const id = setTimeout(() => {
      fetch(`/api/projects/${proyecto.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paso4: { ...(proyecto.paso4 ?? { videoGenerado: false }), timeline: clips } }),
      }).catch(() => {})
    }, 800)
    return () => clearTimeout(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips])

  // Keyboard: Ctrl/Cmd+Z undo, Ctrl+Shift+Z / Ctrl+Y redo
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo(); else undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault(); redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Load recursos list on mount
  useEffect(() => {
    fetch(`/api/projects/${proyecto.id}/recursos`)
      .then(r => r.ok ? r.json() : { recursos: [] })
      .then(d => setRecursos(d.recursos ?? []))
      .catch(() => {})
  }, [proyecto.id])

  async function uploadRecursos(files: FileList | File[]) {
    const arr = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (!arr.length) return
    setUploadingRecurso(true)
    const fd = new FormData()
    arr.forEach(f => fd.append('imagenes', f))
    try {
      const res = await fetch(`/api/projects/${proyecto.id}/recursos`, { method: 'POST', body: fd })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
      setRecursos(d.recursos ?? [])
      toast.success(`${arr.length} imagen(es) subida(s)`)
    } catch (e) { toast.error('Error al subir: ' + String(e)) }
    setUploadingRecurso(false)
  }

  async function deleteRecurso(filename: string) {
    try {
      const res = await fetch(`/api/projects/${proyecto.id}/recursos?filename=${encodeURIComponent(filename)}`, { method: 'DELETE' })
      const d = await res.json()
      if (res.ok) setRecursos(d.recursos ?? [])
    } catch {}
  }

  function makeRecursoClip(recursoFilename: string): EditorClip {
    return {
      id: newClipId(),
      src: 'recurso',
      filename: recursoFilename,
      duracion: durBase,
      motion: randomMotion(),
      transition: 'crossfade',
      colorGrade: 'cinematic',
    }
  }

  // Replace the image of an existing clip (drop on top of a plano)
  function replaceClipImage(clipPos: number, recursoFilename: string) {
    commitClips(prev => prev.map((c, i) => i === clipPos
      ? { ...c, src: 'recurso', filename: recursoFilename, depthMapFile: undefined }
      : c))
    toast.success(`Imagen reemplazada en plano ${clipPos + 1}`)
  }

  // Insert a new clip before/after a position (drop in the gap)
  function insertClip(atPos: number, recursoFilename: string) {
    const clip = makeRecursoClip(recursoFilename)
    commitClips(prev => {
      const next = [...prev]
      next.splice(atPos, 0, clip)
      return next
    })
    setCurrentFrame(atPos)
    toast.success(`Plano insertado en posición ${atPos + 1}`)
  }

  function deleteClip(clipPos: number) {
    if (clips.length <= 1) { toast.error('Debe quedar al menos un plano'); return }
    commitClips(prev => prev.filter((_, i) => i !== clipPos))
    setCurrentFrame(f => Math.max(0, Math.min(f, clips.length - 2)))
    toast.success('Plano eliminado')
  }

  // Decode audio → store raw samples for waveform drawing
  useEffect(() => {
    let cancelled = false
    async function decodeAudio() {
      try {
        const res = await fetch(audioUrl)
        const buf = await res.arrayBuffer()
        const actx = new AudioContext()
        const decoded = await actx.decodeAudioData(buf)
        actx.close()
        if (cancelled) return
        waveformDataRef.current = { samples: decoded.getChannelData(0), duration: decoded.duration }
        setWaveformReady(true)
      } catch { /* audio not ready */ }
    }
    decodeAudio()
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl])

  // Draw waveform in shot-visual coordinates so it aligns with thumbnails
  function drawWaveform(totalPx: number, shotWidthsArg: number[], shotStartsArg: number[], shotsArg: EditorClip[]) {
    const canvas = waveformRef.current
    const data = waveformDataRef.current
    if (!canvas || !data || data.samples.length === 0) return
    const { samples: ch, duration: audioDur } = data
    if (audioDur === 0) return

    canvas.width = totalPx
    const W = totalPx
    const H = canvas.height
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, W, H)
    const mid = H / 2

    const sLefts = shotWidthsArg.reduce<number[]>((acc, w, i) => {
      acc.push(i === 0 ? 0 : acc[i - 1] + shotWidthsArg[i - 1] + TIMELINE_GAP_PX)
      return acc
    }, [])

    // Samples per second (accurate)
    const sampleRate = ch.length / audioDur

    for (let px = 0; px < W; px++) {
      // Find which shot this pixel is in
      let shotIdx = shotsArg.length - 1
      for (let i = 0; i < sLefts.length; i++) {
        if (px < sLefts[i] + shotWidthsArg[i]) { shotIdx = i; break }
      }
      // Time in seconds for this pixel
      const withinShot = Math.max(0, px - sLefts[shotIdx]) / Math.max(1, shotWidthsArg[shotIdx])
      const t = (shotStartsArg[shotIdx] ?? 0) + withinShot * (shotsArg[shotIdx]?.duracion ?? 0)

      // Map time → samples (using real audio duration)
      const centerSample = Math.floor(t * sampleRate)
      // Window = samples per pixel (how many real samples this pixel covers)
      const samplesPerPx = Math.max(1, Math.floor((shotsArg[shotIdx]?.duracion ?? 1) * sampleRate / shotWidthsArg[shotIdx]))
      let peak = 0
      const end = Math.min(ch.length, centerSample + samplesPerPx)
      for (let j = centerSample; j < end; j++) {
        const v = Math.abs(ch[j])
        if (v > peak) peak = v
      }

      const amp = peak * mid * 0.92
      ctx.fillStyle = `rgba(43,122,255,${0.3 + peak * 0.6})`
      ctx.fillRect(px, mid - amp, 1, amp * 2 || 1)
    }
  }

  // Preload audio on mount so currentTime is always settable
  useEffect(() => {
    const audio = new Audio(audioUrl)
    audio.preload = 'auto'
    // HTMLMediaElement.volume only accepts [0,1] — the mixer sliders go to 200% (a real boost
    // ffmpeg can apply at export time), so clamp for live preview instead of throwing.
    audio.volume = Math.min(1, Math.max(0, proyecto.audioMix?.vozVolumen ?? 1))
    audio.onloadedmetadata = () => setAudioDuration(audio.duration)
    audio.onended = () => { setPlaying(false); rafRef.current && cancelAnimationFrame(rafRef.current) }
    audioRef.current = audio
    return () => { audio.pause(); audioRef.current = null }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl])

  // Accumulated start times derived from shots.duracion — source of truth for playback timing
  const shotStarts = useMemo(() => {
    const starts: number[] = []
    let acc = 0
    for (const clip of clips) { starts.push(acc); acc += clip.duracion }
    return starts
  }, [clips])

  const getFrameAtTime = useCallback((t: number) => {
    let result = 0
    for (let i = 0; i < shotStarts.length; i++) {
      if (shotStarts[i] <= t) result = i
      else break
    }
    return result
  }, [shotStarts])

  const getShotProgress = useCallback((frameIdx: number, t: number) => {
    const dur = clips[frameIdx]?.duracion ?? durBase
    const start = shotStarts[frameIdx] ?? 0
    return Math.min(1, Math.max(0, (t - start) / dur))
  }, [clips, shotStarts, durBase])

  const getCurrentSubtitle = useCallback((t: number) => {
    const seg = transcriptSegs.find(s => t >= s.start && t <= s.end + 0.1)
    return seg?.text ?? null
  }, [transcriptSegs])

  const renderFrame = useCallback((t: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const cw = canvas.width, ch = canvas.height
    ctx.clearRect(0, 0, cw, ch)
    const frameIdx = getFrameAtTime(t)
    const shot = clips[frameIdx]
    if (!shot) return
    const el = imgCacheRef.current.get(shot.id)
    if (!el?.complete || !el.naturalWidth) return
    const progress = getShotProgress(frameIdx, t)
    const XFADE = 0.45
    const nextShot = clips[frameIdx + 1]
    const nextEl = nextShot ? imgCacheRef.current.get(nextShot.id) : null
    const shotEnd = (shotStarts[frameIdx] ?? 0) + (shot.duracion ?? durBase)
    const inTransition = shot.transition !== 'cut' && nextEl?.complete && t > shotEnd - XFADE
    const xfadeProgress = inTransition ? Math.min(1, (t - (shotEnd - XFADE)) / XFADE) : 0
    applyColorGrade(ctx, shot.colorGrade)
    const depthEl = shot.depthMapFile ? depthCacheRef.current.get(shot.depthMapFile) ?? null : null
    const offscreen = offscreenRef.current ?? (offscreenRef.current = document.createElement('canvas'))
    if (inTransition && xfadeProgress > 0) {
      ctx.globalAlpha = 1 - xfadeProgress
      drawImageFit(ctx, el, cw, ch, progress, shot.motion, depthEl, offscreen)
      if (shot.transition === 'zoom-blur') ctx.filter = `blur(${Math.round(xfadeProgress * 8)}px) ${COLOR_FILTERS[shot.colorGrade] || ''}`
      const nextDepth = nextShot?.depthMapFile ? depthCacheRef.current.get(nextShot.depthMapFile) ?? null : null
      ctx.globalAlpha = xfadeProgress
      ctx.filter = COLOR_FILTERS[nextShot?.colorGrade ?? 'none'] || ''
      drawImageFit(ctx, nextEl!, cw, ch, 0, nextShot?.motion ?? 'none', nextDepth, offscreen)
      ctx.globalAlpha = 1; ctx.filter = ''
    } else {
      drawImageFit(ctx, el, cw, ch, progress, shot.motion, depthEl, offscreen)
      ctx.filter = ''
    }
    if (showSubs) { const sub = getCurrentSubtitle(t); if (sub) drawSubtitle(ctx, sub, cw, ch) }
  }, [getFrameAtTime, getShotProgress, getCurrentSubtitle, clips, shotStarts, durBase, showSubs])

  useEffect(() => { renderFrameRef.current = renderFrame })

  useEffect(() => { renderFrame(currentTime) }, [currentFrame, renderFrame, currentTime])

  const tick = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    const t = audio.currentTime
    setCurrentTime(t)
    const frame = getFrameAtTime(t)
    setCurrentFrame(prev => { if (prev !== frame) setExpandedShot(frame); return frame })
    renderFrame(t)
    if (!audio.ended && !audio.paused) rafRef.current = requestAnimationFrame(tick)
    else if (audio.ended) setPlaying(false)
  }, [getFrameAtTime, renderFrame])

  function seekTo(t: number) {
    const audio = audioRef.current
    if (audio) {
      // Pause first so browser doesn't fight the seek
      if (!audio.paused) { audio.pause(); setPlaying(false) }
      audio.currentTime = t
    }
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null }
    setCurrentTime(t)
    const frame = getFrameAtTime(t)
    setCurrentFrame(frame); setExpandedShot(frame)
    renderFrame(t)
  }

  function togglePlay() {
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
      rafRef.current && cancelAnimationFrame(rafRef.current)
      setPlaying(false)
    } else {
      // Browsers reset currentTime to 0 after audio.ended — only re-sync in that specific case.
      // Unconditionally forcing audio.currentTime here would stomp a seek that just happened,
      // since `currentTime` is React state and can lag one render behind the audio element's
      // actual (already correct) position.
      if (audio.ended) audio.currentTime = currentTime
      audio.play().catch(() => {})
      rafRef.current && cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(tick)
      setPlaying(true)
    }
  }

  // Update a clip by position. effects/duration changes record undo history.
  function updateClip(pos: number, patch: Partial<EditorClip>) {
    commitClips(prev => prev.map((c, i) => i === pos ? { ...c, ...patch } : c))
  }

  // Live update (no history) — used during drag-resize; commit on release
  function updateClipLive(pos: number, patch: Partial<EditorClip>) {
    setClips(prev => prev.map((c, i) => i === pos ? { ...c, ...patch } : c))
  }

  // Apply current clip's value of a field to every clip
  function applyToAll(field: 'motion' | 'transition' | 'colorGrade') {
    const cur = clips[currentFrame]
    if (!cur) return
    const val = cur[field]
    commitClips(prev => prev.map(c => ({ ...c, [field]: val })))
    const labels = { motion: 'Movimiento', transition: 'Transición', colorGrade: 'Color' }
    toast.success(`${labels[field]} aplicado a todos los planos`)
  }

  function randomizeAll() {
    const transitions: TransitionType[] = ['cut', 'crossfade', 'zoom-blur']
    const colors: ColorGrade[] = ['none', 'cinematic', 'warm', 'cool', 'bw', 'vintage']
    commitClips(prev => prev.map(c => ({
      ...c,
      motion: randomMotion(),
      transition: transitions[Math.floor(Math.random() * transitions.length)],
      colorGrade: colors[Math.floor(Math.random() * colors.length)],
    })))
    toast.success('Efectos aleatorizados')
  }

  function resyncDurations() {
    const byIndex = new Map((proyecto.paso2?.imagenesVisuales ?? []).map(img => [img.index, img]))
    const sorted = [...(proyecto.paso2?.imagenesVisuales ?? [])].sort((a, b) => a.index - b.index)
    const nextByIndex = new Map(sorted.map((img, i) => [img.index, sorted[i + 1]]))
    let changed = 0
    commitClips(prev => prev.map(c => {
      if (c.src !== 'image' || c.origIndex == null) return c
      const img = byIndex.get(c.origIndex)
      if (!img || img.finSeg <= img.inicioSeg) return c
      const dur = screenDuracion(img, nextByIndex.get(c.origIndex))
      if (dur === c.duracion) return c
      changed++
      return { ...c, duracion: dur }
    }))
    toast.success(changed > 0 ? `${changed} plano${changed === 1 ? '' : 's'} resincronizado${changed === 1 ? '' : 's'} con el audio` : 'Ya estaba sincronizado')
  }

  async function generateDepth(pos: number) {
    const clip = clips[pos]
    if (!clip || clip.origIndex == null) { toast.error('Profundidad solo disponible en planos originales'); return }
    setGeneratingDepth(pos)
    const res = await fetch('/api/generate/depth', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, imageIndex: clip.origIndex }),
    })
    const data = await res.json()
    setGeneratingDepth(null)
    if (data.depthMapFile) {
      const el = new Image()
      el.src = `/api/files/image?proyectoId=${proyecto.id}&filename=${data.depthMapFile}`
      depthCacheRef.current.set(data.depthMapFile, el)
      updateClipLive(pos, { depthMapFile: data.depthMapFile })
      toast.success('Mapa de profundidad generado ✨')
    } else {
      apiErrorToast(data.error || 'Error generando profundidad')
    }
  }

  async function exportVideo() {
    // Desktop build: this machine IS the server — native ffmpeg (fluent-ffmpeg subprocess)
    // is faster than the browser/WASM path the hosted web version uses.
    setExporting(true)
    setExportPercent(0)
    const controller = new AbortController()
    exportAbortRef.current = controller
    try {
      const clipsPayload = clips.map(c => ({ src: c.src, filename: c.filename, duracion: c.duracion }))
      const res = await fetch('/api/generate/video', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, clips: clipsPayload }),
        signal: controller.signal,
      })
      let filename: string | undefined
      let errMsg: string | undefined
      let wasCancelled = false
      await consumeNdjsonStream(res, (ev) => {
        if (ev.type === 'progress') { if (typeof ev.percent === 'number') setExportPercent(ev.percent) }
        else if (ev.type === 'done') filename = ev.filename as string
        else if (ev.type === 'error') errMsg = ev.error as string
        else if (ev.type === 'cancelled') wasCancelled = true
      })
      if (filename) {
        setExportPercent(100)
        const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
        onUpdate(updated); setVideoReady(true); playCompletionSound(); toast.success('Video exportado')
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

  function downloadVideo() {
    const a = document.createElement('a')
    a.href = `/api/files/video?proyectoId=${proyecto.id}`
    a.download = `${proyecto.nombre}.mp4`
    a.click()
  }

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

  async function downloadProjectPack() {
    setExportingZip(true)
    const timings = clips.filter(c => c.origIndex != null).map(c => ({ index: c.origIndex, duracion: c.duracion }))
    const res = await fetch('/api/generate/project-zip', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, timings }),
    })
    setExportingZip(false)
    if (!res.ok) { const { error } = await res.json().catch(() => ({ error: `HTTP ${res.status}` })); toast.error(`Error ZIP: ${error}`); return }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `${proyecto.nombre}_pack.zip`; a.click()
    URL.revokeObjectURL(url)
  }

  const dur = audioDuration || clips.reduce((s, t) => s + t.duracion, 0)
  const pct = dur > 0 ? (currentTime / dur) * 100 : 0

  const totalShotDur = clips.reduce((a, s) => a + s.duracion, 0)
  const numShots = clips.length || 1
  // At zoom=1: fill container exactly. PX_PER_SEC derived from available width.
  const basePxPerSec = timelineContainerWidth > 0 && totalShotDur > 0
    ? (timelineContainerWidth - TIMELINE_GAP_PX * (numShots - 1)) / totalShotDur
    : 28
  const PX_PER_SEC = basePxPerSec * timelineZoom
  const MIN_PX = timelineContainerWidth > 0 ? (timelineContainerWidth - TIMELINE_GAP_PX * (numShots - 1)) / numShots : 56
  const shotWidthsGlobal = clips.map(s => Math.max(MIN_PX, s.duracion * PX_PER_SEC))
  const shotLeftsGlobal = shotWidthsGlobal.reduce<number[]>((acc, w, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + shotWidthsGlobal[i - 1] + TIMELINE_GAP_PX)
    return acc
  }, [])
  const totalPxGlobal = (shotLeftsGlobal[shotLeftsGlobal.length - 1] ?? 0) + (shotWidthsGlobal[shotWidthsGlobal.length - 1] ?? 0)

  // Redraw waveform when samples arrive or clips change
  useEffect(() => {
    if (waveformReady) drawWaveform(totalPxGlobal, shotWidthsGlobal, shotStarts, clips)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waveformReady, clips])

  return (
    <div className="space-y-5">
      <ExportProgressOverlay open={exporting} percent={exportPercent} status="Renderizando video localmente…" />

      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <Film className="w-4 h-4" style={{ color: AC }} />
            <h2 className="font-bold text-base" style={{ color: TXT }}>Editor de Video</h2>
          </div>
          <p className="text-xs font-mono" style={{ color: MUTED }}>{clips.length} planos · {dur.toFixed(1)}s</p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {/* Undo / redo */}
          <div className="flex gap-1">
            <button onClick={undo} disabled={!history.length} title="Deshacer (Ctrl+Z)"
              className="flex items-center justify-center w-8 h-8 rounded-xl border text-xs transition-all hover:opacity-80 disabled:opacity-30"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button onClick={redo} disabled={!future.length} title="Rehacer (Ctrl+Shift+Z)"
              className="flex items-center justify-center w-8 h-8 rounded-xl border text-xs transition-all hover:opacity-80 disabled:opacity-30"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <button onClick={() => setShowSubs(v => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all"
            style={{
              background: showSubs ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.04)',
              borderColor: showSubs ? AC : BORDER,
              color: showSubs ? AC : MUTED,
            }}>
            <Subtitles className="w-3.5 h-3.5" /> Subtítulos
          </button>

          {transcriptSegs.length > 0 && (
            <div className="flex gap-1">
              {['srt', 'vtt'].map(fmt => (
                <a key={fmt} href={`/api/generate/subtitles?proyectoId=${proyecto.id}&format=${fmt}`} download
                  className="text-xs px-2 py-1.5 rounded-xl border flex items-center gap-1 transition-all"
                  style={{ borderColor: BORDER, color: MUTED }}
                  onMouseEnter={e => (e.currentTarget.style.color = TXT)}
                  onMouseLeave={e => (e.currentTarget.style.color = MUTED)}>
                  ↓ {fmt.toUpperCase()}
                </a>
              ))}
            </div>
          )}

          <a href={`/api/generate/export-prompts?proyectoId=${proyecto.id}`} download
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <FileText className="w-3.5 h-3.5" /> Prompts .txt
          </a>

          <button onClick={randomizeAll}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <Shuffle className="w-3.5 h-3.5" /> Aleatorizar
          </button>

          <button onClick={resyncDurations} title="Recalcula la duración de cada plano para que coincida con las pausas reales del audio"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <RefreshCw className="w-3.5 h-3.5" /> Resincronizar con audio
          </button>

          <button onClick={downloadProjectPack} disabled={exportingZip}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <Download className="w-3.5 h-3.5" />
            {exportingZip ? 'Generando…' : 'Pack Premiere'}
          </button>

          {exporting && (
            <button onClick={cancelarExport}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
              style={{ borderColor: 'rgba(239,68,68,0.35)', color: '#ef4444', background: 'rgba(239,68,68,0.08)' }}>
              <X className="w-3.5 h-3.5" /> Cancelar
            </button>
          )}
          <button onClick={exportVideo} disabled={exporting || clips.length === 0}
            className="flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {exporting ? 'Exportando…' : videoReady ? 'Re-exportar' : 'Exportar MP4'}
          </button>

          {videoReady && (
            <>
              <button onClick={() => setShowLightbox(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
                style={{ background: 'rgba(43,122,255,0.08)', borderColor: AC, color: AC }}>
                <Play className="w-3.5 h-3.5" /> Ver video
              </button>
              <button onClick={downloadVideo}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm transition-all hover:opacity-80"
                style={{ borderColor: BORDER, color: MUTED }}>
                <Download className="w-3.5 h-3.5" /> Descargar
              </button>
              <button onClick={handleExportYouTubePack} disabled={exportingPack}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm transition-all hover:opacity-80 disabled:opacity-40"
                style={{ borderColor: BORDER, color: MUTED }}>
                {exportingPack ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderOutput className="w-3.5 h-3.5" />}
                {exportingPack ? 'Exportando…' : 'Pack YouTube'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main layout: 3 columns — config 25% · recursos 25% · video 50%. Height-capped with its
          own scroll (instead of growing with content, e.g. an expanded shot's motion/transition/
          color panel) so the Timeline below always stays on-screen without scrolling the page. */}
      <div className="flex gap-4 items-start" style={{ maxHeight: 'calc(100vh - 300px)', overflowY: 'auto' }}>
        {/* Col 1: shot config panel (25%) — audio mixer lives here too, off the full-width top
            bar, so the player column to the right gets the full width. */}
        <div className="w-1/4 shrink-0 space-y-3">
        <AudioMixerPanel proyecto={proyecto} onUpdate={onUpdate} showRecursosVolume={false}
          onVozVolume={v => { if (audioRef.current) audioRef.current.volume = Math.min(1, Math.max(0, v)) }} />
        {clips[currentFrame] && (() => {
          const shot = clips[currentFrame]
          if (!shot) return null
          return (
            <div className="rounded-xl border overflow-hidden" style={{ borderColor: BORDER }}>
              {/* Shot header */}
              <div className="flex items-center gap-3 p-3" style={{ background: 'rgba(240,244,255,0.02)' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={clipUrl(shot)} alt=""
                  className="w-16 h-10 object-cover rounded-lg shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold flex items-center gap-1.5" style={{ color: TXT }}>
                    Plano {currentFrame + 1}
                    {shot.src === 'recurso' && <span className="text-[8px] font-mono px-1 py-px rounded" style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>subido</span>}
                  </p>
                  <p className="text-xs truncate" style={{ color: MUTED }}>{shot.linea || shot.filename}</p>
                </div>
                {/* Duration controls */}
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => updateClip(currentFrame, { duracion: Math.max(0.5, Math.round((shot.duracion - 0.5) * 10) / 10) })}
                    className="w-7 h-7 rounded-lg border flex items-center justify-center text-sm font-bold transition-all hover:opacity-80"
                    style={{ borderColor: BORDER, color: MUTED }}>−</button>
                  <span className="text-sm font-mono w-10 text-center" style={{ color: TXT }}>{shot.duracion.toFixed(1)}s</span>
                  <button onClick={() => updateClip(currentFrame, { duracion: Math.round((shot.duracion + 0.5) * 10) / 10 })}
                    className="w-7 h-7 rounded-lg border flex items-center justify-center text-sm font-bold transition-all hover:opacity-80"
                    style={{ borderColor: BORDER, color: MUTED }}>+</button>
                </div>
                <button onClick={() => deleteClip(currentFrame)} title="Eliminar plano"
                  className="transition-opacity opacity-40 hover:opacity-100" style={{ color: '#f87171' }}>
                  <Trash2 className="w-4 h-4" />
                </button>
                <button onClick={() => setExpandedShot(expandedShot === currentFrame ? null : currentFrame)}
                  className="transition-opacity opacity-40 hover:opacity-100" style={{ color: MUTED }}>
                  <ChevronDown className={`w-4 h-4 transition-transform ${expandedShot === currentFrame ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {/* Expanded controls */}
              {expandedShot === currentFrame && (
                <div className="p-4 border-t space-y-4" style={{ borderColor: BORDER }}>
                  {/* Motion */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>
                        Movimiento de cámara
                      </p>
                      <button onClick={() => applyToAll('motion')}
                        className="text-[10px] font-mono px-2 py-0.5 rounded-md border transition-all hover:opacity-80"
                        style={{ borderColor: 'rgba(43,122,255,0.3)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                        Aplicar a todos
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {MOTION_OPTIONS.map(opt => (
                        <Pill key={opt.value} active={shot.motion === opt.value}
                          onClick={() => updateClip(currentFrame, { motion: opt.value })}>
                          {opt.label}
                        </Pill>
                      ))}
                    </div>
                    {shot.motion === 'parallax' && shot.origIndex != null && (
                      <div className="flex items-center gap-2 mt-1">
                        {shot.depthMapFile ? (
                          <div className="flex items-center gap-1.5 text-xs" style={{ color: '#22c55e' }}>
                            <Layers className="w-3.5 h-3.5" />
                            Mapa de profundidad listo
                            <button onClick={() => generateDepth(currentFrame)}
                              disabled={generatingDepth === currentFrame}
                              className="underline opacity-60 hover:opacity-100 ml-1" style={{ color: MUTED }}>
                              (regenerar)
                            </button>
                          </div>
                        ) : (
                          <button onClick={() => generateDepth(currentFrame)}
                            disabled={generatingDepth === currentFrame}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
                            {generatingDepth === currentFrame
                              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              : <Layers className="w-3.5 h-3.5" />}
                            {generatingDepth === currentFrame ? 'Analizando profundidad…' : 'Generar mapa de profundidad IA'}
                          </button>
                        )}
                        {!shot.depthMapFile && (
                          <span className="text-xs" style={{ color: 'rgba(240,244,255,0.2)' }}>(usa HuggingFace API)</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Transition */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>
                        Transición hacia siguiente plano
                      </p>
                      <button onClick={() => applyToAll('transition')}
                        className="text-[10px] font-mono px-2 py-0.5 rounded-md border transition-all hover:opacity-80"
                        style={{ borderColor: 'rgba(43,122,255,0.3)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                        Aplicar a todos
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      {TRANSITION_OPTIONS.map(opt => (
                        <Pill key={opt.value} active={shot.transition === opt.value}
                          onClick={() => updateClip(currentFrame, { transition: opt.value })}>
                          {opt.label}
                        </Pill>
                      ))}
                    </div>
                  </div>

                  {/* Color */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>
                        Color
                      </p>
                      <button onClick={() => applyToAll('colorGrade')}
                        className="text-[10px] font-mono px-2 py-0.5 rounded-md border transition-all hover:opacity-80"
                        style={{ borderColor: 'rgba(43,122,255,0.3)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                        Aplicar a todos
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {COLOR_OPTIONS.map(opt => (
                        <Pill key={opt.value} active={shot.colorGrade === opt.value}
                          onClick={() => updateClip(currentFrame, { colorGrade: opt.value })}>
                          {opt.label}
                        </Pill>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })()}
        </div>{/* end col 1: config */}

        {/* Col 2: recursos (25%) */}
        <div className="w-1/4 shrink-0 space-y-3">
        {/* Recursos: media library */}
        <div className="rounded-xl border overflow-hidden" style={{ borderColor: BORDER }}>
          <button onClick={() => setRecursosOpen(o => !o)}
            className="w-full flex items-center gap-2 p-3 transition-all hover:opacity-90"
            style={{ background: 'rgba(240,244,255,0.02)' }}>
            <FolderOpen className="w-4 h-4" style={{ color: AC }} />
            <span className="text-xs font-semibold flex-1 text-left" style={{ color: TXT }}>Recursos</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded" style={{ background: 'rgba(240,244,255,0.06)', color: MUTED }}>{recursos.length}</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${recursosOpen ? 'rotate-180' : ''}`} style={{ color: MUTED }} />
          </button>

          {recursosOpen && (
            <div className="p-3 border-t space-y-3" style={{ borderColor: BORDER }}>
              {/* Drop zone / upload */}
              <div
                onDragOver={e => { e.preventDefault() }}
                onDrop={e => {
                  e.preventDefault()
                  if (e.dataTransfer.files?.length) uploadRecursos(e.dataTransfer.files)
                }}
                onClick={() => recursoFileRef.current?.click()}
                className="rounded-lg border border-dashed flex flex-col items-center justify-center gap-1.5 py-4 cursor-pointer transition-all hover:opacity-80"
                style={{ borderColor: 'rgba(43,122,255,0.3)', background: 'rgba(43,122,255,0.04)' }}>
                {uploadingRecurso
                  ? <Loader2 className="w-4 h-4 animate-spin" style={{ color: AC }} />
                  : <Upload className="w-4 h-4" style={{ color: AC }} />}
                <span className="text-[11px] font-medium" style={{ color: MUTED }}>
                  {uploadingRecurso ? 'Subiendo…' : 'Arrastra o haz clic para subir'}
                </span>
              </div>
              <input ref={recursoFileRef} type="file" accept="image/*" multiple className="hidden"
                onChange={e => { if (e.target.files) uploadRecursos(e.target.files); e.target.value = '' }} />

              {/* Thumbnails grid */}
              {recursos.length > 0 ? (
                <>
                  <p className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.3)' }}>
                    Arrastra una imagen sobre un plano para reemplazarla
                  </p>
                  <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto">
                    {recursos.map(rec => (
                      <div key={rec} draggable
                        onDragStart={e => { e.dataTransfer.setData('text/recurso', rec); e.dataTransfer.effectAllowed = 'copy' }}
                        className="group relative aspect-square rounded-lg overflow-hidden border cursor-grab active:cursor-grabbing"
                        style={{ borderColor: BORDER, background: '#0d0d14' }}
                        title={rec}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/files/recurso?proyectoId=${proyecto.id}&filename=${encodeURIComponent(rec)}`} alt={rec}
                          className="w-full h-full object-cover pointer-events-none" />
                        <button onClick={() => deleteRecurso(rec)}
                          className="absolute top-1 right-1 p-1 rounded-md opacity-0 group-hover:opacity-100 transition-opacity"
                          style={{ background: 'rgba(0,0,0,0.7)', color: '#f87171' }}>
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-center py-1" style={{ color: 'rgba(240,244,255,0.25)' }}>
                  Sin recursos. Sube imágenes para usarlas en tus planos.
                </p>
              )}
            </div>
          )}
        </div>
        </div>{/* end col 2: recursos */}

        {/* Col 3: canvas + video (50%) */}
        <div className="flex-1 min-w-0 space-y-2">

      {/* Canvas preview */}
      <div className="group relative rounded-2xl overflow-hidden bg-black mx-auto"
        onDragOver={e => { if (e.dataTransfer.types.includes('text/recurso')) { e.preventDefault(); setDragOverShot(currentFrame) } }}
        onDragLeave={() => setDragOverShot(null)}
        onDrop={e => {
          e.preventDefault()
          const rec = e.dataTransfer.getData('text/recurso')
          setDragOverShot(null)
          if (rec) replaceClipImage(currentFrame, rec)
        }}
        style={{ aspectRatio: proyecto.aspectRatio === '16:9' ? '16/9' : '9/16', maxHeight: '42vh', width: '100%', maxWidth: proyecto.aspectRatio === '16:9' ? 'calc(42vh * 16 / 9)' : 'calc(42vh * 9 / 16)', outline: dragOverShot === currentFrame ? '2px solid #22c55e' : 'none' }}>
        <canvas ref={canvasRef}
          width={proyecto.aspectRatio === '16:9' ? 1280 : 720}
          height={proyecto.aspectRatio === '16:9' ? 720 : 1280}
          className="w-full h-full object-contain" />
        <button onClick={togglePlay} className="absolute inset-0 flex items-center justify-center group">
          <div className="w-14 h-14 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
            style={{ background: 'rgba(0,0,0,0.65)' }}>
            {playing ? <Pause className="w-6 h-6 text-white" /> : <Play className="w-6 h-6 text-white ml-0.5" />}
          </div>
        </button>
        <div className="absolute bottom-3 left-3 text-xs font-mono px-2 py-0.5 rounded"
          style={{ background: 'rgba(0,0,0,0.6)', color: 'rgba(255,255,255,0.6)' }}>
          {currentTime.toFixed(1)}s / {dur.toFixed(1)}s · Plano {currentFrame + 1}/{clips.length}
        </div>
        {/* Fullscreen button */}
        <button
          onClick={() => canvasRef.current?.requestFullscreen?.()}
          className="absolute bottom-3 right-3 p-1.5 rounded-lg opacity-0 group-hover:opacity-80 hover:opacity-100 transition-opacity"
          style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}
          title="Pantalla completa">
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        {/* Drop hint overlay */}
        {dragOverShot === currentFrame ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
            style={{ background: 'rgba(34,197,94,0.12)' }}>
            <ImagePlus className="w-7 h-7 mb-1" style={{ color: '#22c55e' }} />
            <span className="text-xs font-semibold text-white">Soltar para reemplazar este plano</span>
          </div>
        ) : null}
      </div>

      </div>{/* end right column */}
      </div>{/* end main flex row */}

      {/* Timeline — full width */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
            Timeline de planos
          </p>
          <div className="flex items-center gap-1">
            <button onClick={() => setTimelineZoom(z => Math.max(1, Math.round((z - Math.max(0.2, z * 0.15)) * 10) / 10))}
              className="w-6 h-6 rounded border flex items-center justify-center text-xs font-bold transition-all hover:opacity-80"
              style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.04)' }}>−</button>
            <span className="text-[10px] font-mono w-12 text-center" style={{ color: MUTED }}>{Math.round(timelineZoom * 100)}%</span>
            <button onClick={() => setTimelineZoom(z => Math.min(10, Math.round((z + Math.max(0.2, z * 0.15)) * 10) / 10))}
              className="w-6 h-6 rounded border flex items-center justify-center text-xs font-bold transition-all hover:opacity-80"
              style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.04)' }}>+</button>
          </div>
        </div>
        {/* overflowX always 'auto' — at zoom<=1 the shots are sized to average out to exactly
            the container width, but shots with above-average duration widen past their "fair
            share" (shotWidthsGlobal uses Math.max(minPx, ...)), so with enough shots of uneven
            length the actual total can still exceed the container even at 100%. */}
        <div ref={timelineContainerRef} style={{
          overflowX: 'auto',
          overscrollBehaviorX: 'contain',
          scrollbarWidth: 'thin',
          scrollbarColor: 'rgba(43,122,255,0.35) rgba(240,244,255,0.04)',
        }}>
          <style>{`.timeline-scroll::-webkit-scrollbar{height:4px}.timeline-scroll::-webkit-scrollbar-track{background:rgba(240,244,255,0.04);border-radius:9px}.timeline-scroll::-webkit-scrollbar-thumb{background:rgba(43,122,255,0.4);border-radius:9px}`}</style>
          {(() => {
            const shotWidths = shotWidthsGlobal
            const shotLefts = shotLeftsGlobal
            const totalPx = totalPxGlobal

            const shotProgress = getShotProgress(currentFrame, currentTime)
            const visualLeft = (shotLefts[currentFrame] ?? 0) + shotProgress * (shotWidths[currentFrame] ?? 0)
            const visualPct = totalPx > 0 ? (visualLeft / totalPx) * 100 : 0

            // fraction: 0-1 position within the visual timeline
            function fractionToTime(frac: number): number {
              const xPx = frac * totalPx
              for (let i = 0; i < shotLefts.length; i++) {
                const right = shotLefts[i] + shotWidths[i]
                if (xPx <= right || i === shotLefts.length - 1) {
                  const p = Math.max(0, Math.min(1, (xPx - shotLefts[i]) / shotWidths[i]))
                  return (shotStarts[i] ?? 0) + p * (clips[i]?.duracion ?? durBase)
                }
              }
              return 0
            }

            // Resize (drag right edge) handlers
            function onResizeDown(e: React.PointerEvent, pos: number) {
              e.stopPropagation()
              ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
              resizeRef.current = { pos, startX: e.clientX, startDur: clips[pos]?.duracion ?? durBase, snapshot: clipsRef.current, moved: false }
            }
            function onResizeMove(e: React.PointerEvent) {
              const r = resizeRef.current
              if (!r) return
              const dx = e.clientX - r.startX
              const newDur = Math.max(0.5, Math.round((r.startDur + dx / PX_PER_SEC) * 10) / 10)
              if (newDur !== (clips[r.pos]?.duracion ?? -1)) { r.moved = true; updateClipLive(r.pos, { duracion: newDur }) }
            }
            function onResizeUp() {
              const r = resizeRef.current
              if (r?.moved) { setHistory(h => [...h, r.snapshot].slice(-60)); setFuture([]) }
              resizeRef.current = null
            }

            // Insert drop-zone (gap) — a thin target between thumbnails
            const insertZone = (at: number) => (
              <div key={`iz-${at}`}
                onDragOver={e => { if (e.dataTransfer.types.includes('text/recurso')) { e.preventDefault(); setInsertAt(at) } }}
                onDragLeave={() => setInsertAt(s => s === at ? null : s)}
                onDrop={e => {
                  e.preventDefault()
                  const rec = e.dataTransfer.getData('text/recurso')
                  setInsertAt(null); setDragOverShot(null)
                  if (rec) insertClip(at, rec)
                }}
                className="flex-shrink-0 self-stretch rounded transition-all"
                style={{ width: insertAt === at ? 24 : TIMELINE_GAP_PX, background: insertAt === at ? 'rgba(34,197,94,0.55)' : 'rgba(240,244,255,0.04)' }}
                title="Insertar plano aquí"
              />
            )

            return (
              <div className="timeline-scroll" style={{ width: totalPx, minWidth: totalPx }}>
                {/* Seek bar */}
                <div className="relative flex items-center mb-1 cursor-pointer"
                  style={{ height: 28, minWidth: totalPx }}
                  onPointerDown={e => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    const r = e.currentTarget.getBoundingClientRect()
                    seekTo(fractionToTime(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))))
                  }}
                  onPointerMove={e => {
                    if (e.buttons !== 1) return
                    const r = e.currentTarget.getBoundingClientRect()
                    seekTo(fractionToTime(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))))
                  }}>
                  <div className="absolute inset-x-0 rounded-full" style={{ top: '50%', transform: 'translateY(-50%)', height: 4, background: 'rgba(240,244,255,0.08)' }}>
                    <div className="absolute h-full rounded-full" style={{ width: `${visualPct}%`, background: `linear-gradient(90deg, rgba(43,122,255,0.4), rgba(43,122,255,0.7))` }} />
                    {clips.map((_, i) => i > 0 && (
                      <div key={i} className="absolute top-1/2 -translate-y-1/2 w-px"
                        style={{ height: 10, left: `${(shotLefts[i] / totalPx) * 100}%`, background: 'rgba(240,244,255,0.3)' }} />
                    ))}
                  </div>
                  <div className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full pointer-events-none"
                    style={{ left: `calc(${visualPct}% - 8px)`, background: AC, boxShadow: `0 0 10px rgba(43,122,255,0.7), 0 0 0 2px rgba(43,122,255,0.2)` }} />
                </div>
                {/* Thumbnails with insert-zones between them + resize handles */}
                <div className="flex gap-0 items-stretch" style={{ minHeight: 52 }}>
                  {insertZone(0)}
                  {clips.map((clip, i) => {
                    const isActive = currentFrame === i
                    const isDropTarget = dragOverShot === i
                    return (
                      <div key={clip.id} className="flex items-stretch">
                        <div onClick={() => { setCurrentFrame(i); seekTo(shotStarts[i] ?? 0) }}
                          onDragOver={e => { if (e.dataTransfer.types.includes('text/recurso')) { e.preventDefault(); setDragOverShot(i) } }}
                          onDragLeave={() => setDragOverShot(s => s === i ? null : s)}
                          onDrop={e => {
                            e.preventDefault()
                            const rec = e.dataTransfer.getData('text/recurso')
                            setDragOverShot(null)
                            if (rec) replaceClipImage(i, rec)
                          }}
                          className="relative flex-shrink-0 rounded-lg overflow-hidden border-2 cursor-pointer transition-all group/thumb"
                          style={{ width: shotWidths[i], height: 52, borderColor: isDropTarget ? '#22c55e' : isActive ? AC : 'rgba(240,244,255,0.1)', boxShadow: isDropTarget ? '0 0 14px rgba(34,197,94,0.6)' : isActive ? `0 0 12px rgba(43,122,255,0.4)` : 'none' }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={clipUrl(clip)} alt="" className="w-full h-full object-cover pointer-events-none" />
                          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
                            style={{ background: isDropTarget ? 'rgba(34,197,94,0.3)' : isActive ? 'rgba(43,122,255,0.2)' : 'rgba(0,0,0,0.45)' }}>
                            <span className="text-white text-[9px] font-bold">{i + 1}</span>
                            <span className="text-[8px]" style={{ color: 'rgba(255,255,255,0.7)' }}>{clip.duracion.toFixed(1)}s</span>
                          </div>
                          {/* Resize handle (right edge) */}
                          <div
                            onPointerDown={e => onResizeDown(e, i)}
                            onPointerMove={onResizeMove}
                            onPointerUp={onResizeUp}
                            onClick={e => e.stopPropagation()}
                            className="absolute top-0 right-0 h-full cursor-ew-resize opacity-0 group-hover/thumb:opacity-100 transition-opacity"
                            style={{ width: 8, background: 'linear-gradient(90deg, transparent, rgba(43,122,255,0.8))' }}
                            title="Arrastra para cambiar duración" />
                        </div>
                        {insertZone(i + 1)}
                      </div>
                    )
                  })}
                </div>
                {/* Waveform */}
                <div className="relative mt-1" style={{ height: 36 }}>
                  <canvas ref={el => {
                    // @ts-ignore
                    waveformRef.current = el
                    if (el) {
                      el.width = totalPx; el.height = 36
                      requestAnimationFrame(() => drawWaveform(totalPx, shotWidths, shotStarts, clips))
                    }
                  }} width={totalPx} height={36}
                    style={{ width: totalPx, height: 36, display: 'block', borderRadius: 4, background: 'rgba(240,244,255,0.03)' }} />
                  <div className="absolute top-0 bottom-0 w-px pointer-events-none"
                    style={{ left: `${visualPct}%`, background: 'rgba(43,122,255,0.8)' }} />
                  {clips.map((_, i) => i > 0 && (
                    <div key={i} className="absolute top-0 bottom-0 w-px pointer-events-none"
                      style={{ left: `${(shotLefts[i] / totalPx) * 100}%`, background: 'rgba(240,244,255,0.12)' }} />
                  ))}
                </div>
              </div>
            )
          })()}
        </div>
      </div>

      {/* Lightbox */}
      {showLightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.92)' }}
          onClick={() => setShowLightbox(false)}>
          <div className="relative w-full max-w-4xl" onClick={e => e.stopPropagation()}>
            <button onClick={() => setShowLightbox(false)}
              className="absolute -top-10 right-0 text-sm flex items-center gap-1 transition-opacity opacity-50 hover:opacity-100"
              style={{ color: TXT }}>
              ✕ Cerrar
            </button>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video key={videoUrl} controls autoPlay className="w-full rounded-2xl shadow-2xl" style={{ maxHeight: '80vh' }}>
              <source src={videoUrl} type="video/mp4" />
            </video>
          </div>
        </div>
      )}
    </div>
  )
}
