'use client'
import { useRef, useState, useEffect, useCallback, useMemo } from 'react'
import { Proyecto, VeoSFragment } from '@/types'
import { toast } from 'sonner'
import {
  Upload, Loader2, CheckCircle2, Play, Pause, Sparkles, Download,
  Volume2, VolumeX, Maximize2, RefreshCw, ImageIcon, Film, Subtitles, FileText, Package, FolderOutput, X,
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
const TIMELINE_GAP_PX = 6

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

// Leading number in the filename determines fragment order (e.g. "3.mp4", "clip_07.mov", "07 - escena.mp4")
function extractLeadingNumber(filename: string): number | null {
  const match = filename.match(/(\d+)/)
  return match ? parseInt(match[1], 10) : null
}

export default function PasoVeoSContinuidadEditorView({ proyecto, onUpdate }: Props) {
  const veoS = proyecto.continuidad
  const fragmentos = useMemo(() => [...(veoS?.fragmentos ?? [])].sort((a, b) => a.index - b.index), [veoS])

  const [currentIdx, setCurrentIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportPercent, setExportPercent] = useState(0)
  const [exportStatus, setExportStatus] = useState('')
  const [exportingPack, setExportingPack] = useState(false)
  const [replacingIdx, setReplacingIdx] = useState<number | null>(null)
  // Optimistic per-fragment mute overrides (index → muted), always wins over server value until synced
  const [muteOverrides, setMuteOverrides] = useState<Record<number, boolean>>({})

  // Two video elements, double-buffered: while one plays (active), the other silently preloads
  // the NEXT fragment's clip. Advancing swaps which one is visible/active instead of reassigning
  // .src on a single element — that reassignment forces a decode/buffer restart, which painted a
  // black frame for the ~100-300ms it took to load, visible as a "black clip" between fragments.
  const videoRefA = useRef<HTMLVideoElement>(null)
  const videoRefB = useRef<HTMLVideoElement>(null)
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0)
  // Which fragment.index is currently loaded into slot 0/1 (null = empty) — lets preload skip
  // redundant reloads and lets tick() know whether the next fragment is actually ready to swap to.
  // Tracks index AND resolved URL per slot, not just index — a fragment's video can go from
  // "missing" to "just uploaded" without its index ever changing (see importar-video), and an
  // index-only check would wrongly think that slot was already showing the right thing and
  // skip reassigning the <video> element's src, leaving the old (blank) state on screen until
  // something else forced a reload (e.g. navigating away and back, which remounts everything).
  type SlotLoad = { idx: number | null; url: string }
  const slotFragIdxRef = useRef<[SlotLoad, SlotLoad]>([{ idx: null, url: '' }, { idx: null, url: '' }])
  const audioRef = useRef<HTMLAudioElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const singleFileInputRef = useRef<HTMLInputElement>(null)
  const timelineRef = useRef<HTMLDivElement>(null)
  const playerWrapRef = useRef<HTMLDivElement>(null)
  const [timelineWidth, setTimelineWidth] = useState(0)
  const rafRef = useRef<number | null>(null)
  const clockRef = useRef<{ startPerf: number } | null>(null)
  const tickRef = useRef<() => void>(() => {})
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const exportAbortRef = useRef<AbortController | null>(null)

  // Waveform: each fragment has its OWN separate audio file (no single project-wide track like
  // the classic editor), so samples are decoded and cached per-fragment, then painted into the
  // same visual pixel space as the thumbnails below.
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null)
  const waveformDataRef = useRef<Map<number, { samples: Float32Array; duration: number }>>(new Map())
  const audioCtxRef = useRef<AudioContext | null>(null)
  const [waveformVersion, setWaveformVersion] = useState(0)

  // Clamp instead of a setState-in-effect — the fragment list can shrink (re-fragmented
  // upstream) after currentIdx was set to a now out-of-range position.
  const safeIdx = fragmentos.length ? Math.min(currentIdx, fragmentos.length - 1) : 0
  const current = fragmentos[safeIdx]
  const importedCount = fragmentos.filter(f => f.videoImportado).length
  const allImported = fragmentos.length > 0 && importedCount === fragmentos.length
  const videoGenerado = !!proyecto.paso4?.videoGenerado

  // Excludes image stand-ins deliberately — a <video> element can't decode a still image (shows
  // up as a blank/black frame, not an error), so those must never reach el.src. They're rendered
  // through videoStandInImageUrl below, as a plain <img>, instead.
  const videoUrl = useCallback((f?: VeoSFragment) =>
    f?.videoImportado && f.nombreArchivoVideo && !f.videoEsImagen ? `/api/files/veos-video?proyectoId=${proyecto.id}&filename=${f.nombreArchivoVideo}` : '',
  [proyecto.id])
  // Same underlying file (saveVeoSFragmentoVideo saves whatever was uploaded, image or video,
  // under nombreArchivoVideo either way) — just served to an <img> instead of a <video>.
  const videoStandInImageUrl = useCallback((f?: VeoSFragment) =>
    f?.videoImportado && f.nombreArchivoVideo && f.videoEsImagen ? `/api/files/veos-video?proyectoId=${proyecto.id}&filename=${f.nombreArchivoVideo}` : '',
  [proyecto.id])
  const audioUrl = useCallback((f?: VeoSFragment) =>
    f?.audioGenerado && f.nombreArchivoAudio ? `/api/files/veos-audio?proyectoId=${proyecto.id}&filename=${f.nombreArchivoAudio}` : '',
  [proyecto.id])
  const imgUrl = useCallback((f?: VeoSFragment) =>
    f?.imagenGenerada && f.nombreArchivoImagen ? `/api/files/veos-imagen?proyectoId=${proyecto.id}&filename=${f.nombreArchivoImagen}` : '',
  [proyecto.id])

  const effectiveMuted = useCallback((f?: VeoSFragment) => {
    if (!f) return true
    return muteOverrides[f.index] ?? f.muted ?? true
  }, [muteOverrides])

  const slotRef = useCallback((slot: 0 | 1) => (slot === 0 ? videoRefA : videoRefB), [])

  // Silently loads a fragment's video into the given slot without playing it — used to buffer
  // the NEXT fragment ahead of time so the swap-on-advance has no visible black frame.
  const preloadVideoIntoSlot = useCallback((slot: 0 | 1, f?: VeoSFragment) => {
    const el = slotRef(slot).current
    if (!el) return
    const wantIdx = f?.index ?? null
    const url = videoUrl(f)
    const loaded = slotFragIdxRef.current[slot]
    if (loaded.idx === wantIdx && loaded.url === url) return
    slotFragIdxRef.current[slot] = { idx: wantIdx, url }
    el.muted = true
    if (url) { el.src = url; el.load() } else { el.removeAttribute('src'); el.load() }
  }, [slotRef, videoUrl])

  useEffect(() => {
    const el = timelineRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setTimelineWidth(entry.contentRect.width))
    ro.observe(el); setTimelineWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // Decode each fragment's own audio into raw samples for the waveform, once each. Runs whenever
  // the set of available audio files changes (new fragments get audio generated, etc.)
  const audioFilesKey = fragmentos.map(f => f.nombreArchivoAudio ?? '').join('|')
  useEffect(() => {
    let cancelled = false
    async function decodeAll() {
      const toDecode = fragmentos.filter(f => f.audioGenerado && f.nombreArchivoAudio && !waveformDataRef.current.has(f.index))
      if (!toDecode.length) return
      if (!audioCtxRef.current) audioCtxRef.current = new AudioContext()
      const actx = audioCtxRef.current
      for (const f of toDecode) {
        try {
          const res = await fetch(audioUrl(f))
          const buf = await res.arrayBuffer()
          const decoded = await actx.decodeAudioData(buf)
          if (cancelled) return
          waveformDataRef.current.set(f.index, { samples: decoded.getChannelData(0), duration: decoded.duration })
        } catch { /* skip this fragment's waveform on decode failure */ }
      }
      if (!cancelled) setWaveformVersion(v => v + 1)
    }
    decodeAll()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioFilesKey])

  // Draw the combined waveform strip in the same visual pixel space as the thumbnails —
  // each pixel column maps to a fragment (via lefts/widths), then to a position within THAT
  // fragment's own decoded sample buffer (not a shared timeline).
  function drawWaveform(totalPxArg: number, widthsArg: number[], leftsArg: number[], frags: VeoSFragment[]) {
    const canvas = waveformCanvasRef.current
    if (!canvas || totalPxArg <= 0) return
    canvas.width = totalPxArg
    const W = totalPxArg, H = canvas.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, W, H)
    const mid = H / 2

    for (let px = 0; px < W; px++) {
      let idx = frags.length - 1
      for (let i = 0; i < leftsArg.length; i++) {
        if (px < leftsArg[i] + widthsArg[i]) { idx = i; break }
      }
      const frag = frags[idx]
      const data = frag ? waveformDataRef.current.get(frag.index) : null
      if (!data || !frag) continue
      const withinFrag = Math.max(0, px - leftsArg[idx]) / Math.max(1, widthsArg[idx])
      const t = withinFrag * frag.duracion
      const sampleRate = data.samples.length / data.duration
      const centerSample = Math.floor(t * sampleRate)
      const samplesPerPx = Math.max(1, Math.floor((frag.duracion * sampleRate) / widthsArg[idx]))
      let peak = 0
      const end = Math.min(data.samples.length, centerSample + samplesPerPx)
      for (let j = centerSample; j < end; j++) {
        const v = Math.abs(data.samples[j])
        if (v > peak) peak = v
      }
      const amp = peak * mid * 0.92
      ctx.fillStyle = `rgba(43,122,255,${0.3 + peak * 0.6})`
      ctx.fillRect(px, mid - amp, 1, amp * 2 || 1)
    }
  }

  // ── Playback engine ──────────────────────────────────────────────────────
  // Two independent media elements (imported video's own track + per-fragment
  // narration) share no common clock, so a wall-clock drives advancement instead
  // of relying on either element's `ended` event — mirrors the local editor's
  // multi-source playback approach.
  const tick = useCallback(() => {
    if (!clockRef.current) return
    const frag = fragmentos[safeIdx]
    // frag.duracion is the slot reserved at script time (10-25s in Modo Variable), not the real
    // narration length — advancing on it left a silent gap (audio shorter than the slot) or kept
    // the imported clip playing past where the narration ended (clip longer than the slot).
    // The decoded audio buffer (already loaded for the waveform) has the real duration, so
    // use that to drive advancement — trims the clip to the audio, no gap between fragments.
    const realDur = frag ? waveformDataRef.current.get(frag.index)?.duration : undefined
    const dur = realDur ?? frag?.duracion ?? 0
    const elapsed = (performance.now() - clockRef.current.startPerf) / 1000
    if (elapsed >= dur) {
      if (safeIdx + 1 >= fragmentos.length) {
        setPlaying(false); clockRef.current = null; setCurrentTime(dur)
        return
      }
      clockRef.current = null
      const nextIdx = safeIdx + 1
      const nextFrag = fragmentos[nextIdx]
      const inactiveSlot: 0 | 1 = activeSlot === 0 ? 1 : 0
      // If the next fragment's video is already buffered in the inactive slot, swap to it —
      // no src reassignment, no black frame. Otherwise fall back to loading on the active slot
      // (brief black frame, unavoidable without a head start — e.g. right after a manual seek).
      const inactiveLoaded = slotFragIdxRef.current[inactiveSlot]
      if (inactiveLoaded.idx === (nextFrag?.index ?? null) && inactiveLoaded.url === videoUrl(nextFrag)) {
        setActiveSlot(inactiveSlot)
      }
      // Reset in the SAME batch as the index change — otherwise there's one render with the new
      // safeIdx but the old (near-max) currentTime still in state, which makes elapsedTotal
      // spike forward for a frame before the load-fragment effect resets it back to 0 — visible
      // as the timeline jumping ahead then snapping back at every fragment boundary.
      setCurrentTime(0)
      setCurrentIdx(nextIdx)
      return
    }
    setCurrentTime(elapsed)
    rafRef.current = requestAnimationFrame(() => tickRef.current())
  }, [safeIdx, fragmentos, activeSlot, videoUrl])
  useEffect(() => { tickRef.current = tick }, [tick])

  // Load current fragment's media whenever the selected fragment changes
  useEffect(() => {
    const f = fragmentos[safeIdx]
    const a = audioRef.current
    // <audio> is always mounted (unlike the video slots), so this is the only element we
    // strictly need to proceed — audio-only fragments must still play.
    if (!a) return

    const activeEl = slotRef(activeSlot).current
    const wantIdx = f?.index ?? null
    const vUrl = videoUrl(f)
    const activeLoaded = slotFragIdxRef.current[activeSlot]
    if (activeEl && (activeLoaded.idx !== wantIdx || activeLoaded.url !== vUrl)) {
      // Active slot doesn't already hold this exact fragment+video (manual seek, first load,
      // a video that just got uploaded for this same fragment, etc.) — load directly.
      // Unavoidable brief black frame here since there was no time to preload.
      slotFragIdxRef.current[activeSlot] = { idx: wantIdx, url: vUrl }
      if (vUrl) { activeEl.src = vUrl } else { activeEl.removeAttribute('src'); activeEl.load() }
    }
    // HTMLMediaElement.volume only accepts [0,1] — the mixer sliders go to 200% (a real boost
    // ffmpeg can apply at export time), so clamp for live preview instead of throwing.
    if (activeEl) {
      activeEl.muted = effectiveMuted(f)
      activeEl.volume = Math.min(1, Math.max(0, proyecto.audioMix?.recursosVolumen ?? 1))
    }

    const aUrl = audioUrl(f)
    if (aUrl) { a.src = aUrl } else { a.removeAttribute('src') }
    a.volume = Math.min(1, Math.max(0, proyecto.audioMix?.vozVolumen ?? 1))
    setCurrentTime(0)
    if (playing) {
      if (activeEl) activeEl.currentTime = 0
      a.currentTime = 0
      clockRef.current = { startPerf: performance.now() }
      if (activeEl && videoUrl(f)) activeEl.play().catch(() => {})
      if (aUrl) a.play().catch(() => {})
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => tickRef.current())
    } else {
      activeEl?.pause(); a.pause()
    }

    // Get a head start buffering the NEXT fragment's video into whichever slot is free —
    // by the time playback naturally reaches it, it should already be decoded and ready to
    // swap to instantly.
    const inactiveSlot: 0 | 1 = activeSlot === 0 ? 1 : 0
    preloadVideoIntoSlot(inactiveSlot, fragmentos[safeIdx + 1])
    // Re-run not just when navigating fragments (safeIdx) but also when the SELECTED fragment's
    // own video/audio filename changes in place — e.g. re-uploading the currently-viewed
    // fragment's video swaps the placeholder for a freshly-mounted <video> whose src otherwise
    // would never get set until the user navigated away and back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeIdx, activeSlot, fragmentos.length, current?.nombreArchivoVideo, current?.nombreArchivoAudio, current?.videoImportado])

  // Live-apply mute changes to whatever is currently loaded, without reloading src
  useEffect(() => {
    const activeEl = slotRef(activeSlot).current
    if (activeEl && current) activeEl.muted = effectiveMuted(current)
  }, [muteOverrides, current, effectiveMuted, activeSlot, slotRef])

  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }, [])
  useEffect(() => () => {
    // Guard against double-close: React Strict Mode's dev mount→cleanup→mount cycle runs this
    // cleanup once before the ref's AudioContext is actually done for good, and the ref (unlike
    // component state) survives that remount — so without resetting it to null here, the next
    // mount reuses the already-closed context and the real unmount closes it a second time.
    audioCtxRef.current?.close().catch(() => {})
    audioCtxRef.current = null
  }, [])

  function togglePlay() {
    const activeEl = slotRef(activeSlot).current
    if (playing) {
      setPlaying(false)
      activeEl?.pause(); audioRef.current?.pause()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      clockRef.current = null
      return
    }
    // A fragment with no video yet can still be previewed by ear — only block when there's
    // genuinely nothing to play.
    if (!current?.videoImportado && !current?.audioGenerado) { toast.error('Este fragmento no tiene audio ni video todavía'); return }
    setPlaying(true)
    clockRef.current = { startPerf: performance.now() - currentTime * 1000 }
    activeEl?.play().catch(() => {})
    audioRef.current?.play().catch(() => {})
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => tickRef.current())
  }

  function seekToFragment(idx: number) {
    if (idx === safeIdx) return
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    clockRef.current = null
    setCurrentIdx(idx)
  }

  function fullscreen() {
    playerWrapRef.current?.requestFullscreen?.()
  }

  // ── Mute persistence ─────────────────────────────────────────────────────
  function schedulePersist(overrides: Record<number, boolean>) {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current)
    persistTimerRef.current = setTimeout(async () => {
      if (!veoS) return
      const updatedFrags = veoS.fragmentos.map(f => ({ ...f, muted: overrides[f.index] ?? f.muted ?? true }))
      try {
        const res = await fetch(`/api/projects/${proyecto.id}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ veoS: { ...veoS, fragmentos: updatedFrags } }),
        })
        if (res.ok) onUpdate(await res.json())
      } catch { /* keep local overrides, will retry on next toggle */ }
    }, 700)
  }

  function toggleMuteOne(index: number) {
    setMuteOverrides(prev => {
      const cur = prev[index] ?? fragmentos.find(f => f.index === index)?.muted ?? true
      const next = { ...prev, [index]: !cur }
      schedulePersist(next)
      return next
    })
  }

  function toggleMuteAll(muted: boolean) {
    setMuteOverrides(prev => {
      const next = { ...prev }
      for (const f of fragmentos) next[f.index] = muted
      schedulePersist(next)
      return next
    })
  }

  const allMuted = fragmentos.length > 0 && fragmentos.every(f => effectiveMuted(f))

  // ── Upload (folder, matched by the NUMBER in each filename — not by position) ───────────
  // Matching by sorted position used to silently shift every fragment after a gap (e.g. missing
  // "76.mp4" would upload file "77.mp4" into fragment 76's slot, "78.mp4" into 77's, etc.).
  // Matching by the actual number means a missing file just leaves that one fragment's slot
  // untouched — upload the rest, come back and fill the gap later (with another video, or a
  // still image as a stand-in) via "Subir video de este fragmento" on that one.
  async function handleFolderSelect(files: FileList | null) {
    if (!files || !files.length) return
    const mediaFiles = Array.from(files).filter(f => f.type.startsWith('video/') || f.type.startsWith('image/'))
    if (!mediaFiles.length) return toast.error('No se encontraron videos ni imágenes en la carpeta')

    const withNumbers = mediaFiles
      .map(f => ({ file: f, num: extractLeadingNumber(f.name) }))
      .filter((x): x is { file: File; num: number } => x.num !== null)

    if (withNumbers.length !== mediaFiles.length) {
      toast.error('Algunos archivos no tienen número en el nombre — nómbralos como 1.mp4, 2.mp4, etc.')
      return
    }

    const byNum = new Map(withNumbers.map(x => [x.num, x.file]))
    const matched = fragmentos.filter(f => byNum.has(f.index))
    if (!matched.length) {
      toast.error('Ningún archivo coincide con los números de fragmento de este proyecto')
      return
    }

    setUploading(true)
    setUploadProgress({ done: 0, total: matched.length })
    for (let i = 0; i < matched.length; i++) {
      const fragIndex = matched[i].index
      const fd = new FormData()
      fd.append('proyectoId', proyecto.id)
      fd.append('index', String(fragIndex))
      fd.append('video', byNum.get(fragIndex)!)
      const res = await fetch('/api/veos-continuidad/importar-video', { method: 'POST', body: fd })
      if (!res.ok) {
        const d = await res.json()
        toast.error(`Error subiendo fragmento ${fragIndex}: ${d.error}`)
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
    toast.success(
      missing > 0
        ? `${matched.length} importados — faltan ${missing} fragmento(s). Subilos con "Subir video de este fragmento" (o una imagen como stand-in).`
        : `${matched.length} videos importados y ordenados`
    )
  }

  async function handleSingleReplace(index: number, file: File) {
    setReplacingIdx(index)
    try {
      const fd = new FormData()
      fd.append('proyectoId', proyecto.id)
      fd.append('index', String(index))
      fd.append('video', file)
      const res = await fetch('/api/veos-continuidad/importar-video', { method: 'POST', body: fd })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success(`Video del fragmento ${index} actualizado`)
    } catch (e) { toast.error('Error al subir: ' + String(e)) }
    setReplacingIdx(null)
  }

  async function exportarVideo() {
    // Desktop build: native ffmpeg server route (this machine IS the server) — faster than
    // the browser/WASM path the hosted web version uses.
    setExporting(true)
    setExportPercent(0)
    setExportStatus('Renderizando video localmente…')
    const controller = new AbortController()
    exportAbortRef.current = controller
    try {
      const res = await fetch('/api/veos-continuidad/exportar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id }),
        signal: controller.signal,
      })
      let filename: string | undefined
      let errMsg: string | undefined
      let wasCancelled = false
      await consumeNdjsonStream(res, (ev) => {
        if (ev.type === 'progress') {
          // Never regress the bar on a malformed/missing percent — keep the last known value
          // instead of falling back to 0 (that fallback is exactly what used to make the bar
          // visibly reset to zero between fragments).
          if (typeof ev.percent === 'number') setExportPercent(ev.percent)
          if (ev.fragment && ev.totalFragments) setExportStatus(`Fragmento ${ev.fragment}/${ev.totalFragments}…`)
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

  // ── Timeline geometry (mirrors the classic editor's zoom/width math) ────
  const totalDur = fragmentos.reduce((s, f) => s + f.duracion, 0)
  const numFrags = fragmentos.length || 1
  const basePxPerSec = timelineWidth > 0 && totalDur > 0
    ? (timelineWidth - TIMELINE_GAP_PX * (numFrags - 1)) / totalDur
    : 28
  const pxPerSec = basePxPerSec * zoom
  const minPx = timelineWidth > 0 ? (timelineWidth - TIMELINE_GAP_PX * (numFrags - 1)) / numFrags : 56
  const widths = fragmentos.map(f => Math.max(minPx, f.duracion * pxPerSec))
  const lefts = widths.reduce<number[]>((acc, w, i) => { acc.push(i === 0 ? 0 : acc[i - 1] + widths[i - 1] + TIMELINE_GAP_PX); return acc }, [])
  const totalPx = (lefts[lefts.length - 1] ?? 0) + (widths[widths.length - 1] ?? 0)

  const elapsedTotal = fragmentos.slice(0, safeIdx).reduce((s, f) => s + f.duracion, 0) + currentTime
  const overallPct = totalDur > 0 ? (elapsedTotal / totalDur) * 100 : 0

  useEffect(() => {
    drawWaveform(totalPx, widths, lefts, fragmentos)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalPx, zoom, waveformVersion, fragmentos.length, totalDur])

  if (!fragmentos.length) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Fragmentos requeridos</p>
        <p className="text-sm" style={{ color: MUTED }}>Completa fragmentación, audio y prompts primero.</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <ExportProgressOverlay open={exporting} percent={exportPercent} status={exportStatus} />
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <Film className="w-4 h-4" style={{ color: AC }} />
            <h2 className="font-bold text-base" style={{ color: TXT }}>Editor Continuidad</h2>
          </div>
          <p className="text-xs font-mono" style={{ color: MUTED }}>
            {fragmentos.length} fragmentos · {totalDur.toFixed(1)}s · {importedCount}/{fragmentos.length} videos importados
          </p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <button onClick={() => toggleMuteAll(!allMuted)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
            style={{
              background: allMuted ? 'rgba(240,244,255,0.04)' : 'rgba(34,197,94,0.1)',
              borderColor: allMuted ? BORDER : 'rgba(34,197,94,0.3)',
              color: allMuted ? MUTED : '#22c55e',
            }}>
            {allMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            {allMuted ? 'Audio de videos silenciado' : 'Audio de videos activo'}
          </button>

          <div className="flex gap-1">
            {['srt', 'vtt'].map(fmt => (
              <a key={fmt} href={`/api/generate/subtitles?proyectoId=${proyecto.id}&format=${fmt}`} download
                className="text-xs px-2 py-1.5 rounded-xl border flex items-center gap-1 transition-all"
                style={{ borderColor: BORDER, color: MUTED }}
                onMouseEnter={e => (e.currentTarget.style.color = TXT)}
                onMouseLeave={e => (e.currentTarget.style.color = MUTED)}>
                <Subtitles className="w-3.5 h-3.5" /> {fmt.toUpperCase()}
              </a>
            ))}
          </div>

          <a href={`/api/generate/export-prompts?proyectoId=${proyecto.id}`} download
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <FileText className="w-3.5 h-3.5" /> Prompts .txt
          </a>

          <a href={`/api/veos-continuidad/export-zip?proyectoId=${proyecto.id}`} download
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <Package className="w-3.5 h-3.5" /> Exportar proyecto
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

      {/* Height-capped with its own scroll so the Timeline below always stays on-screen
          without scrolling the page. */}
      <div className="flex gap-4 items-start" style={{ maxHeight: 'calc(100vh - 300px)', overflowY: 'auto' }}>
        {/* Left: selected fragment panel + audio mixer (moved off the full-width top bar so
            the player gets the full width to its right) */}
        <div className="w-72 shrink-0 space-y-3">
          <AudioMixerPanel proyecto={proyecto} onUpdate={onUpdate}
            onVozVolume={v => { if (audioRef.current) audioRef.current.volume = Math.min(1, Math.max(0, v)) }}
            onRecursosVolume={v => { const el = slotRef(activeSlot).current; if (el) el.volume = Math.min(1, Math.max(0, v)) }} />
          <div className="rounded-xl border overflow-hidden" style={{ borderColor: BORDER }}>
            <div className="p-3 space-y-2" style={{ background: 'rgba(240,244,255,0.02)' }}>
              <p className="text-xs font-semibold" style={{ color: TXT }}>Fragmento #{current?.index}</p>
              <p className="text-xs leading-relaxed" style={{ color: MUTED }}>{current?.linea}</p>
              <p className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.25)' }}>{current?.duracion.toFixed(1)}s</p>
            </div>
            <div className="p-3 border-t space-y-2" style={{ borderColor: BORDER }}>
              <button onClick={() => current && toggleMuteOne(current.index)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all hover:opacity-80"
                style={{
                  background: effectiveMuted(current) ? 'rgba(240,244,255,0.04)' : 'rgba(34,197,94,0.1)',
                  borderColor: effectiveMuted(current) ? BORDER : 'rgba(34,197,94,0.3)',
                  color: effectiveMuted(current) ? MUTED : '#22c55e',
                }}>
                {effectiveMuted(current) ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                {effectiveMuted(current) ? 'Audio del video silenciado' : 'Audio del video activo'}
              </button>
              <button onClick={() => !replacingIdx && singleFileInputRef.current?.click()} disabled={replacingIdx === current?.index}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                style={{ borderColor: BORDER, color: MUTED }}>
                {replacingIdx === current?.index ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                {current?.videoImportado ? 'Reemplazar este video' : 'Subir video o imagen para este fragmento'}
              </button>
              <input ref={singleFileInputRef} type="file" accept="video/*,image/*" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f && current) handleSingleReplace(current.index, f); e.target.value = '' }} />
            </div>
          </div>

          {/* Upload folder */}
          <div className="rounded-xl border p-4 space-y-2" style={{ background: CARD, borderColor: BORDER }}>
            <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Cargar todos los videos</p>
            <div
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); handleFolderSelect(e.dataTransfer.files) }}
              onClick={() => !uploading && fileInputRef.current?.click()}
              className="rounded-lg border border-dashed flex flex-col items-center gap-2 px-3 py-4 text-center cursor-pointer transition-all hover:opacity-80"
              style={{ borderColor: 'rgba(43,122,255,0.3)', background: 'rgba(43,122,255,0.04)' }}>
              {uploading
                ? <Loader2 className="w-4 h-4 animate-spin" style={{ color: AC }} />
                : <Upload className="w-4 h-4" style={{ color: AC }} />}
              <p className="text-xs font-medium" style={{ color: TXT }}>
                {uploading ? `Subiendo ${uploadProgress?.done ?? 0}/${uploadProgress?.total ?? 0}…` : 'Selecciona la carpeta con los videos numerados'}
              </p>
              <p className="text-[10px]" style={{ color: MUTED }}>1.mp4, 2.mp4… — si falta alguno, subí el resto y completá ese después (video o imagen)</p>
            </div>
            <input ref={fileInputRef} type="file" accept="video/*,image/*" multiple
              // @ts-expect-error webkitdirectory is non-standard but widely supported for folder pickers
              webkitdirectory=""
              className="hidden"
              onChange={e => { handleFolderSelect(e.target.files); e.target.value = '' }} />
          </div>
        </div>

        {/* Right: player */}
        <div className="flex-1 min-w-0 space-y-2">
          <div ref={playerWrapRef} className="group relative rounded-2xl overflow-hidden bg-black mx-auto"
            style={{ aspectRatio: proyecto.aspectRatio === '16:9' ? '16/9' : '9/16', maxHeight: '46vh', width: '100%', maxWidth: proyecto.aspectRatio === '16:9' ? 'calc(46vh * 16 / 9)' : 'calc(46vh * 9 / 16)' }}>
            {/* Both video slots stay mounted always — the inactive one silently preloads the
                next fragment. Visibility toggles via opacity so swapping slots is instant. */}
            <video ref={videoRefA} playsInline className="absolute inset-0 w-full h-full object-contain"
              style={{ opacity: activeSlot === 0 && current?.videoImportado && !current?.videoEsImagen ? 1 : 0, zIndex: activeSlot === 0 ? 2 : 1 }} />
            <video ref={videoRefB} playsInline className="absolute inset-0 w-full h-full object-contain"
              style={{ opacity: activeSlot === 1 && current?.videoImportado && !current?.videoEsImagen ? 1 : 0, zIndex: activeSlot === 1 ? 2 : 1 }} />
            {current?.videoImportado && current?.videoEsImagen && videoStandInImageUrl(current) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={videoStandInImageUrl(current)} alt="" className="absolute inset-0 w-full h-full object-contain" style={{ zIndex: 2 }} />
            )}
            {!current?.videoImportado && (
              imgUrl(current) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imgUrl(current)} alt="" className="absolute inset-0 w-full h-full object-contain opacity-50" />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2" style={{ color: 'rgba(240,244,255,0.2)' }}>
                  <Film className="w-8 h-8" />
                  <p className="text-xs">Sin video importado</p>
                </div>
              )
            )}
            <audio ref={audioRef} className="hidden" />
            {/* The double-buffered video slots have explicit z-index (1/2) to control which is
                visible — without an explicit z-index here too, the active video sits above this
                button and swallows the click before togglePlay ever fires. */}
            <button onClick={togglePlay} className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 3 }}>
              <div className="w-14 h-14 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: 'rgba(0,0,0,0.65)' }}>
                {playing ? <Pause className="w-6 h-6 text-white" /> : <Play className="w-6 h-6 text-white ml-0.5" />}
              </div>
            </button>
            <div className="absolute bottom-3 left-3 text-xs font-mono px-2 py-0.5 rounded" style={{ background: 'rgba(0,0,0,0.6)', color: 'rgba(255,255,255,0.6)', zIndex: 3 }}>
              {elapsedTotal.toFixed(1)}s / {totalDur.toFixed(1)}s · Fragmento {safeIdx + 1}/{fragmentos.length}
            </div>
            <button onClick={fullscreen} className="absolute bottom-3 right-3 p-1.5 rounded-lg opacity-0 group-hover:opacity-80 hover:opacity-100 transition-opacity" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff', zIndex: 3 }} title="Pantalla completa">
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {!current?.videoImportado && current?.audioGenerado && (
            <p className="text-center text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.3)' }}>(solo audio — falta el video)</p>
          )}
        </div>
      </div>

      {/* Timeline */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: MUTED }}>Timeline</p>
          <div className="flex items-center gap-1">
            <button onClick={() => setZoom(z => Math.max(1, Math.round((z - Math.max(0.2, z * 0.15)) * 10) / 10))} className="w-6 h-6 rounded border flex items-center justify-center text-xs hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}>−</button>
            <span className="text-[10px] font-mono w-12 text-center" style={{ color: MUTED }}>{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom(z => Math.min(10, Math.round((z + Math.max(0.2, z * 0.15)) * 10) / 10))} className="w-6 h-6 rounded border flex items-center justify-center text-xs hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}>+</button>
          </div>
        </div>
        {/* overflowX always 'auto' — at zoom<=1 the fragments are sized to average out to
            exactly the container width, but fragments with above-average duration widen past
            their "fair share" (widths.map uses Math.max(minPx, ...)), so with enough fragments
            of uneven length the actual total can still exceed the container even at 100%. */}
        <div ref={timelineRef} style={{ overflowX: 'auto', scrollbarWidth: 'thin', scrollbarColor: 'rgba(43,122,255,0.35) rgba(240,244,255,0.04)' }}>
          <div style={{ width: totalPx, minWidth: totalPx }}>
            {/* Seek bar */}
            <div className="relative flex items-center mb-1" style={{ height: 20, minWidth: totalPx }}>
              <div className="absolute inset-x-0 rounded-full" style={{ top: '50%', transform: 'translateY(-50%)', height: 4, background: 'rgba(240,244,255,0.08)' }}>
                <div className="absolute h-full rounded-full" style={{ width: `${overallPct}%`, background: 'linear-gradient(90deg, rgba(43,122,255,0.4), rgba(43,122,255,0.7))' }} />
              </div>
              <div className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full pointer-events-none" style={{ left: `calc(${overallPct}% - 7px)`, background: AC, boxShadow: '0 0 8px rgba(43,122,255,0.7)' }} />
            </div>
            {/* Thumbnails */}
            <div className="flex gap-1.5">
              {fragmentos.map((f, i) => {
                const isActive = safeIdx === i
                const isMuted = effectiveMuted(f)
                return (
                  <div key={f.index} onClick={() => seekToFragment(i)}
                    className="relative flex-shrink-0 rounded-lg overflow-hidden border-2 cursor-pointer transition-all"
                    style={{ width: widths[i], height: 54, borderColor: isActive ? AC : f.videoImportado ? 'rgba(34,197,94,0.25)' : 'rgba(240,244,255,0.1)', boxShadow: isActive ? '0 0 12px rgba(43,122,255,0.4)' : 'none' }}>
                    {imgUrl(f) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imgUrl(f)} alt="" className="w-full h-full object-cover pointer-events-none" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center" style={{ background: '#15151f' }}>
                        <ImageIcon className="w-3.5 h-3.5" style={{ color: 'rgba(240,244,255,0.15)' }} />
                      </div>
                    )}
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none" style={{ background: isActive ? 'rgba(43,122,255,0.2)' : 'rgba(0,0,0,0.45)' }}>
                      <span className="text-white text-[9px] font-bold">{i + 1}</span>
                      <span className="text-[8px]" style={{ color: 'rgba(255,255,255,0.7)' }}>{f.duracion.toFixed(1)}s</span>
                    </div>
                    {f.videoImportado ? (
                      <CheckCircle2 className="absolute top-1 left-1 w-3 h-3" style={{ color: '#22c55e' }} />
                    ) : (
                      <span className="absolute top-1 left-1 text-[7px] px-1 rounded" style={{ background: 'rgba(245,158,11,0.85)', color: '#000' }}>falta</span>
                    )}
                    <button onClick={e => { e.stopPropagation(); toggleMuteOne(f.index) }}
                      className="absolute top-1 right-1 p-0.5 rounded"
                      style={{ background: 'rgba(0,0,0,0.6)', color: isMuted ? 'rgba(255,255,255,0.5)' : '#22c55e' }}
                      title={isMuted ? 'Activar audio del video' : 'Silenciar audio del video'}>
                      {isMuted ? <VolumeX className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
                    </button>
                  </div>
                )
              })}
            </div>
            {/* Waveform — one per-fragment audio decoded and painted into the same visual pixel space */}
            <div className="relative mt-1.5" style={{ height: 32 }}>
              <canvas ref={waveformCanvasRef} height={32}
                style={{ width: totalPx, height: 32, display: 'block', borderRadius: 4, background: 'rgba(240,244,255,0.03)' }} />
              <div className="absolute top-0 bottom-0 w-px pointer-events-none" style={{ left: `${overallPct}%`, background: 'rgba(43,122,255,0.8)' }} />
              {fragmentos.map((_, i) => i > 0 && (
                <div key={i} className="absolute top-0 bottom-0 w-px pointer-events-none"
                  style={{ left: `${(lefts[i] / totalPx) * 100}%`, background: 'rgba(240,244,255,0.12)' }} />
              ))}
            </div>
          </div>
        </div>
        {!allImported && (
          <p className="text-xs" style={{ color: 'rgba(240,244,255,0.25)' }}>Faltan {fragmentos.length - importedCount} video(s) por importar antes de poder exportar.</p>
        )}
      </div>
    </div>
  )
}
