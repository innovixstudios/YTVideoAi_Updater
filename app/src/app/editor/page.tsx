'use client'
import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Clapperboard, Upload, Image as ImageIcon, Music, Video as VideoIcon, Play, Pause,
  Trash2, Undo2, Redo2, Save, FolderOpen, Maximize2, Loader2, CloudUpload, X, Plus,
} from 'lucide-react'
import { Proyecto } from '@/types'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'

type AssetKind = 'image' | 'video' | 'audio'
interface LocalAsset {
  id: string
  kind: AssetKind
  name: string
  url: string                 // object URL (empty for placeholders from .json)
  size: number
  duration?: number           // video/audio natural duration (s)
  uploaded?: string           // recurso filename once uploaded to account
  uploading?: boolean
}
interface LocalClip {
  id: string
  assetId: string
  duracion: number
}

let idc = 0
const nid = (p = 'x') => `${p}-${(idc++).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`

function detectKind(f: File): AssetKind | null {
  if (f.type.startsWith('image/')) return 'image'
  if (f.type.startsWith('video/')) return 'video'
  if (f.type.startsWith('audio/')) return 'audio'
  return null
}

export default function LocalEditorPage() {
  const router = useRouter()

  const [assets, setAssets] = useState<LocalAsset[]>([])
  const [clips, setClips] = useState<LocalClip[]>([])
  const [audioAssetId, setAudioAssetId] = useState<string | null>(null)
  const [aspect, setAspect] = useState<'16:9' | '9:16'>('16:9')

  const [currentTime, setCurrentTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [currentFrame, setCurrentFrame] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [projectName, setProjectName] = useState('Proyecto sin título')

  // Upload-to-account state
  const [uploadChoice, setUploadChoice] = useState<'pending' | 'yes' | 'no'>('pending')
  const [showUploadPrompt, setShowUploadPrompt] = useState(false)
  const [accountProjectId, setAccountProjectId] = useState<string | null>(null)
  const [showLoadModal, setShowLoadModal] = useState(false)
  const [accountProjects, setAccountProjects] = useState<Proyecto[]>([])
  const [savingAccount, setSavingAccount] = useState(false)

  // Undo / redo
  const [history, setHistory] = useState<LocalClip[][]>([])
  const [future, setFuture] = useState<LocalClip[][]>([])
  const clipsRef = useRef(clips)
  useEffect(() => { clipsRef.current = clips })
  const assetsRef = useRef(assets)
  useEffect(() => { assetsRef.current = assets })

  // Element caches
  const imgCache = useRef<Map<string, HTMLImageElement>>(new Map())
  const vidCache = useRef<Map<string, HTMLVideoElement>>(new Map())
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioElRef = useRef<HTMLAudioElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const clockRef = useRef<{ startPerf: number; startT: number } | null>(null)
  const pendingUploadQueue = useRef<string[]>([])
  const uploadingRef = useRef(false)
  const runUploadsRef = useRef<() => void>(() => {})
  const togglePlayRef = useRef<() => void>(() => {})
  const timelineRef = useRef<HTMLDivElement>(null)
  const [tlWidth, setTlWidth] = useState(0)
  const imgInputRef = useRef<HTMLInputElement>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const jsonInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const el = timelineRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setTlWidth(e.contentRect.width))
    ro.observe(el); setTlWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  function commit(next: LocalClip[] | ((p: LocalClip[]) => LocalClip[])) {
    const resolved = typeof next === 'function' ? (next as (p: LocalClip[]) => LocalClip[])(clipsRef.current) : next
    setHistory(h => [...h, clipsRef.current].slice(-80)); setFuture([]); setClips(resolved)
  }
  const undo = useCallback(() => {
    setHistory(h => { if (!h.length) return h; setFuture(f => [clipsRef.current, ...f].slice(0, 80)); setClips(h[h.length - 1]); return h.slice(0, -1) })
  }, [])
  const redo = useCallback(() => {
    setFuture(f => { if (!f.length) return f; setHistory(h => [...h, clipsRef.current].slice(-80)); setClips(f[0]); return f.slice(1) })
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if (e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); togglePlayRef.current() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, redo])

  const getAsset = useCallback((id: string) => assetsRef.current.find(a => a.id === id), [])
  const assetById = useMemo(() => new Map(assets.map(a => [a.id, a])), [assets])

  // ── Load files ───────────────────────────────────────────────────────────
  async function loadFiles(list: FileList | File[]) {
    const files = Array.from(list)
    const added: LocalAsset[] = []
    const newClips: LocalClip[] = []
    let firstAudio: string | null = null
    for (const f of files) {
      const kind = detectKind(f)
      if (!kind) continue
      const url = URL.createObjectURL(f)
      const asset: LocalAsset = { id: nid('a'), kind, name: f.name, url, size: f.size }
      if (kind === 'image') {
        const el = new Image(); el.src = url; imgCache.current.set(asset.id, el)
        newClips.push({ id: nid('c'), assetId: asset.id, duracion: 4 })
      } else if (kind === 'video') {
        const v = document.createElement('video'); v.src = url; v.muted = true; v.preload = 'metadata'
        await new Promise<void>(res => { v.onloadedmetadata = () => res(); v.onerror = () => res() })
        asset.duration = v.duration || 4
        vidCache.current.set(asset.id, v)
        newClips.push({ id: nid('c'), assetId: asset.id, duracion: Math.max(0.5, Math.round((asset.duration || 4) * 10) / 10) })
      } else if (kind === 'audio') {
        const a = new Audio(url)
        await new Promise<void>(res => { a.onloadedmetadata = () => res(); a.onerror = () => res() })
        asset.duration = a.duration || 0
        if (!firstAudio) firstAudio = asset.id
      }
      added.push(asset)
      pendingUploadQueue.current.push(asset.id)
    }
    if (!added.length) { toast.error('Formato no soportado'); return }
    setAssets(prev => [...prev, ...added])
    if (newClips.length) commit(prev => [...prev, ...newClips])
    if (firstAudio && !audioAssetId) setAudioAssetId(firstAudio)
    // ask about uploading once
    if (uploadChoice === 'pending') setShowUploadPrompt(true)
    else if (uploadChoice === 'yes') runUploadsRef.current()
  }

  // ── Audio element wiring ─────────────────────────────────────────────────
  useEffect(() => {
    const a = audioAssetId ? assets.find(x => x.id === audioAssetId) : null
    if (audioElRef.current) { audioElRef.current.pause(); audioElRef.current = null }
    if (a?.url) {
      const el = new Audio(a.url); el.preload = 'auto'
      el.onended = () => { setPlaying(false); if (rafRef.current) cancelAnimationFrame(rafRef.current) }
      audioElRef.current = el
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioAssetId, assets])

  // ── Timing ───────────────────────────────────────────────────────────────
  const shotStarts = useMemo(() => {
    const s: number[] = []; let acc = 0
    for (const c of clips) { s.push(acc); acc += c.duracion }
    return s
  }, [clips])
  const totalDur = useMemo(() => clips.reduce((a, c) => a + c.duracion, 0), [clips])
  const audioDur = audioAssetId ? (assets.find(a => a.id === audioAssetId)?.duration ?? 0) : 0
  const dur = audioDur || totalDur

  const frameAt = useCallback((t: number) => {
    let r = 0
    for (let i = 0; i < shotStarts.length; i++) { if (shotStarts[i] <= t) r = i; else break }
    return r
  }, [shotStarts])

  // ── Render frame ─────────────────────────────────────────────────────────
  const renderFrame = useCallback((t: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d'); if (!ctx) return
    const cw = canvas.width, ch = canvas.height
    ctx.clearRect(0, 0, cw, ch)
    const idx = frameAt(t)
    const clip = clips[idx]
    if (!clip) return
    const asset = assetsRef.current.find(a => a.id === clip.assetId)
    if (!asset) return
    let el: HTMLImageElement | HTMLVideoElement | undefined
    if (asset.kind === 'image') el = imgCache.current.get(asset.id)
    else if (asset.kind === 'video') {
      const v = vidCache.current.get(asset.id)
      if (v) {
        const local = t - (shotStarts[idx] ?? 0)
        if (!playing && Math.abs(v.currentTime - local) > 0.05) { try { v.currentTime = Math.min(local, (asset.duration ?? 0) - 0.01) } catch {} }
        el = v
      }
    }
    if (!el) return
    const iw = (el as HTMLVideoElement).videoWidth || (el as HTMLImageElement).naturalWidth
    const ih = (el as HTMLVideoElement).videoHeight || (el as HTMLImageElement).naturalHeight
    if (!iw || !ih) return
    const scale = Math.max(cw / iw, ch / ih)
    const w = iw * scale, h = ih * scale
    ctx.drawImage(el, (cw - w) / 2, (ch - h) / 2, w, h)
  }, [clips, frameAt, shotStarts, playing])

  const renderRef = useRef(renderFrame)
  useEffect(() => { renderRef.current = renderFrame })
  useEffect(() => { renderFrame(currentTime) }, [currentFrame, currentTime, renderFrame])

  // ── Playback ─────────────────────────────────────────────────────────────
  const tickRef = useRef<() => void>(() => {})
  const tick = useCallback(() => {
    let t: number
    const audio = audioElRef.current
    if (audio && audioAssetId) t = audio.currentTime
    else if (clockRef.current) {
      if (clockRef.current.startPerf < 0) clockRef.current.startPerf = performance.now()
      t = clockRef.current.startT + (performance.now() - clockRef.current.startPerf) / 1000
    } else t = 0
    if (t >= dur) { t = dur; setCurrentTime(t); setPlaying(false); return }
    setCurrentTime(t)
    const f = frameAt(t)
    setCurrentFrame(f)
    // manage active video playback
    clips.forEach((c, i) => {
      const a = assetsRef.current.find(x => x.id === c.assetId)
      if (a?.kind === 'video') {
        const v = vidCache.current.get(a.id)
        if (v) { if (i === f) { if (v.paused) v.play().catch(() => {}) } else if (!v.paused) v.pause() }
      }
    })
    renderRef.current(t)
    rafRef.current = requestAnimationFrame(() => tickRef.current())
  }, [audioAssetId, dur, frameAt, clips])
  useEffect(() => { tickRef.current = tick })

  function seekTo(t: number) {
    t = Math.max(0, Math.min(dur, t))
    if (playing) { setPlaying(false); if (rafRef.current) cancelAnimationFrame(rafRef.current); audioElRef.current?.pause(); vidCache.current.forEach(v => v.pause()); clockRef.current = null }
    if (audioElRef.current && audioAssetId) audioElRef.current.currentTime = t
    setCurrentTime(t); setCurrentFrame(frameAt(t)); renderRef.current(t)
  }

  function togglePlay() {
    if (playing) {
      setPlaying(false)
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      audioElRef.current?.pause()
      vidCache.current.forEach(v => v.pause())
      clockRef.current = null
    } else {
      if (currentTime >= dur) { setCurrentTime(0); seekTo(0) }
      const startT = currentTime >= dur ? 0 : currentTime
      const audio = audioElRef.current
      if (audio && audioAssetId) { audio.currentTime = startT; audio.play().catch(() => {}) }
      else clockRef.current = { startPerf: -1, startT }
      setPlaying(true)
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => tickRef.current())
    }
  }
  useEffect(() => { togglePlayRef.current = togglePlay })

  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }, [])

  // ── Clip ops ─────────────────────────────────────────────────────────────
  function addClipFromAsset(assetId: string, atPos?: number) {
    const a = getAsset(assetId); if (!a || a.kind === 'audio') return
    const clip: LocalClip = { id: nid('c'), assetId, duracion: a.kind === 'video' ? Math.max(0.5, a.duration ?? 4) : 4 }
    commit(prev => { const n = [...prev]; n.splice(atPos ?? n.length, 0, clip); return n })
  }
  function deleteClip(pos: number) {
    commit(prev => prev.filter((_, i) => i !== pos))
    setCurrentFrame(f => Math.max(0, Math.min(f, clips.length - 2)))
  }
  // Move clip `from` to gap position `to` (0..len). Returns nothing.
  function moveClip(from: number, to: number) {
    if (from === to || from + 1 === to) return // dropped in place
    commit(prev => {
      const arr = [...prev]
      const [m] = arr.splice(from, 1)
      const dest = to > from ? to - 1 : to
      arr.splice(dest, 0, m)
      return arr
    })
  }
  function setClipDur(pos: number, d: number) {
    setClips(prev => prev.map((c, i) => i === pos ? { ...c, duracion: Math.max(0.5, Math.round(d * 10) / 10) } : c))
  }
  function removeAsset(assetId: string) {
    setAssets(prev => prev.filter(a => a.id !== assetId))
    commit(prev => prev.filter(c => c.assetId !== assetId))
    if (audioAssetId === assetId) setAudioAssetId(null)
  }

  // ── Upload to account (background) ───────────────────────────────────────
  async function ensureAccountProject(): Promise<string | null> {
    if (accountProjectId) return accountProjectId
    try {
      const res = await fetch('/api/projects', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea: projectName, nombre: projectName, duracionSegundos: Math.round(dur), idioma: 'es', aspectRatio: aspect }),
      })
      const p = await res.json()
      if (!res.ok) throw new Error(p.error)
      setAccountProjectId(p.id)
      return p.id
    } catch (e) { toast.error('No se pudo crear el proyecto: ' + String(e)); return null }
  }

  async function uploadAsset(pid: string, asset: LocalAsset) {
    if (asset.uploaded || !asset.url) return
    setAssets(prev => prev.map(a => a.id === asset.id ? { ...a, uploading: true } : a))
    try {
      const blob = await (await fetch(asset.url)).blob()
      const file = new File([blob], asset.name, { type: blob.type })
      if (asset.kind === 'audio') {
        const fd = new FormData(); fd.append('audio', file)
        const r = await fetch(`/api/projects/${pid}/audio-upload`, { method: 'POST', body: fd })
        const d = await r.json(); if (!r.ok) throw new Error(d.error)
        setAssets(prev => prev.map(a => a.id === asset.id ? { ...a, uploaded: d.filename, uploading: false } : a))
      } else {
        const fd = new FormData(); fd.append('imagenes', file)
        const r = await fetch(`/api/projects/${pid}/recursos`, { method: 'POST', body: fd })
        const d = await r.json(); if (!r.ok) throw new Error(d.error)
        const saved = d.saved?.[0]
        setAssets(prev => prev.map(a => a.id === asset.id ? { ...a, uploaded: saved, uploading: false } : a))
      }
    } catch {
      setAssets(prev => prev.map(a => a.id === asset.id ? { ...a, uploading: false } : a))
    }
  }

  async function runUploads() {
    if (uploadingRef.current) return
    uploadingRef.current = true
    const pid = await ensureAccountProject()
    if (!pid) { uploadingRef.current = false; return }
    // upload everything not yet uploaded
    while (true) {
      const next = assetsRef.current.find(a => !a.uploaded && !a.uploading && a.url)
      if (!next) break
      await uploadAsset(pid, next)
    }
    pendingUploadQueue.current = []
    uploadingRef.current = false
  }
  useEffect(() => { runUploadsRef.current = runUploads })

  function chooseUpload(yes: boolean) {
    setShowUploadPrompt(false)
    setUploadChoice(yes ? 'yes' : 'no')
    if (yes) { toast.success('Subiendo archivos en segundo plano…'); runUploads() }
    else toast('Archivos solo en esta sesión', { icon: '💾' })
  }

  // ── Save / load project ──────────────────────────────────────────────────
  function saveJSON() {
    const data = {
      version: 1, name: projectName, aspect,
      audio: audioAssetId ? assets.find(a => a.id === audioAssetId)?.name : null,
      clips: clips.map(c => { const a = getAsset(c.assetId); return { name: a?.name, kind: a?.kind, duracion: c.duracion } }),
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a'); link.href = url; link.download = `${projectName.replace(/\s+/g, '_')}.editor.json`; link.click()
    URL.revokeObjectURL(url)
    toast.success('Proyecto exportado (.json — solo el arreglo)')
  }

  function loadJSON(file: File) {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const d = JSON.parse(String(reader.result))
        setProjectName(d.name ?? 'Proyecto')
        setAspect(d.aspect === '9:16' ? '9:16' : '16:9')
        // build placeholder assets (no media) — will link when matching files are loaded
        const ph: LocalAsset[] = []
        const cl: LocalClip[] = []
        for (const c of d.clips ?? []) {
          const a: LocalAsset = { id: nid('a'), kind: c.kind ?? 'image', name: c.name ?? 'archivo', url: '', size: 0 }
          ph.push(a); cl.push({ id: nid('c'), assetId: a.id, duracion: c.duracion ?? 4 })
        }
        setAssets(ph); setClips(cl); setHistory([]); setFuture([])
        toast.success('Proyecto cargado. Carga los archivos por su nombre para vincularlos.')
      } catch { toast.error('Archivo .json inválido') }
    }
    reader.readAsText(file)
  }

  async function saveToAccount() {
    setSavingAccount(true)
    try {
      // ensure media uploaded if user opted in; if opted-out, save arrangement only
      let pid = accountProjectId
      if (uploadChoice === 'yes') { await runUploads(); pid = accountProjectId }
      if (!pid) pid = await ensureAccountProject()
      if (!pid) throw new Error('sin proyecto')
      const timeline = clips.map(c => {
        const a = getAsset(c.assetId)
        return { id: c.id, src: 'recurso' as const, filename: a?.uploaded ?? a?.name ?? '', duracion: c.duracion, motion: 'none' as const, transition: 'cut' as const, colorGrade: 'none' as const }
      })
      const r = await fetch(`/api/projects/${pid}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: projectName, aspectRatio: aspect, paso4: { videoGenerado: false, timeline } }),
      })
      if (!r.ok) throw new Error((await r.json()).error)
      toast.success(uploadChoice === 'yes' ? 'Guardado en tu cuenta ✓' : 'Arreglo guardado (sin archivos)')
    } catch (e) { toast.error('Error al guardar: ' + String(e)) }
    setSavingAccount(false)
  }

  function openLoadModal() {
    fetch('/api/projects').then(r => r.json()).then(d => setAccountProjects(Array.isArray(d) ? d : [])).catch(() => {})
    setShowLoadModal(true)
  }

  const fsCanvas = () => canvasRef.current?.requestFullscreen?.()

  // ── Timeline geometry ────────────────────────────────────────────────────
  const GAP = 4
  const numShots = clips.length || 1
  const basePxPerSec = tlWidth > 0 && totalDur > 0 ? (tlWidth - GAP * (numShots - 1)) / totalDur : 28
  const PX = basePxPerSec * zoom
  const MINPX = tlWidth > 0 ? (tlWidth - GAP * (numShots - 1)) / numShots : 56
  const widths = clips.map(c => Math.max(MINPX, c.duracion * PX))
  const lefts = widths.reduce<number[]>((acc, w, i) => { acc.push(i === 0 ? 0 : acc[i - 1] + widths[i - 1] + GAP); return acc }, [])
  const totalPx = (lefts[lefts.length - 1] ?? 0) + (widths[widths.length - 1] ?? 0)

  const resizeRef = useRef<{ pos: number; startX: number; startDur: number; snap: LocalClip[]; moved: boolean } | null>(null)
  const [dragGap, setDragGap] = useState<number | null>(null)
  const [dragClip, setDragClip] = useState<number | null>(null)

  const empty = assets.length === 0 && clips.length === 0
  const audioAsset = audioAssetId ? assets.find(a => a.id === audioAssetId) : null

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="w-full px-6 py-6 space-y-5" style={{ maxWidth: '98vw', margin: '0 auto' }}>

        {/* Header */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: AC }}>
            <Clapperboard className="w-4 h-4 text-white" />
          </div>
          <input value={projectName} onChange={e => setProjectName(e.target.value)}
            className="bg-transparent font-black text-xl tracking-tight outline-none border-b border-transparent focus:border-[rgba(43,122,255,0.4)]"
            style={{ color: TXT, minWidth: 200 }} />
          <span className="text-xs font-mono" style={{ color: MUTED }}>{clips.length} planos · {dur.toFixed(1)}s</span>
          {uploadChoice !== 'pending' && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded" style={{ background: uploadChoice === 'yes' ? 'rgba(34,197,94,0.12)' : 'rgba(240,244,255,0.06)', color: uploadChoice === 'yes' ? '#22c55e' : MUTED }}>
              {uploadChoice === 'yes' ? 'guardando en cuenta' : 'solo sesión'}
            </span>
          )}
          <div className="flex-1" />
          <div className="flex gap-1">
            <button onClick={undo} disabled={!history.length} title="Deshacer (Ctrl+Z)"
              className="w-8 h-8 rounded-xl border flex items-center justify-center disabled:opacity-30 hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}><Undo2 className="w-3.5 h-3.5" /></button>
            <button onClick={redo} disabled={!future.length} title="Rehacer"
              className="w-8 h-8 rounded-xl border flex items-center justify-center disabled:opacity-30 hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}><Redo2 className="w-3.5 h-3.5" /></button>
          </div>
          <select value={aspect} onChange={e => setAspect(e.target.value as '16:9' | '9:16')}
            className="h-8 rounded-xl border bg-transparent text-xs px-2 outline-none" style={{ borderColor: BORDER, color: MUTED, colorScheme: 'dark' }}>
            <option value="16:9">16:9</option>
            <option value="9:16">9:16</option>
          </select>
          <button onClick={openLoadModal} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}><FolderOpen className="w-3.5 h-3.5" /> Cargar</button>
          <button onClick={saveJSON} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}><Save className="w-3.5 h-3.5" /> Exportar .json</button>
          <button onClick={saveToAccount} disabled={savingAccount || empty} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold hover:opacity-90 disabled:opacity-40" style={{ background: AC, color: '#fff' }}>
            {savingAccount ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />} Guardar en cuenta
          </button>
        </div>

        {empty ? (
          /* Empty state — big drop zone */
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); if (e.dataTransfer.files?.length) loadFiles(e.dataTransfer.files) }}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-3 cursor-pointer transition-all"
            style={{ borderColor: 'rgba(43,122,255,0.3)', background: 'rgba(43,122,255,0.03)', minHeight: '60vh' }}>
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}><Upload className="w-8 h-8" /></div>
            <h2 className="font-black text-2xl tracking-tight">Arrastra tus archivos aquí</h2>
            <p className="text-sm" style={{ color: MUTED }}>Imágenes, video y audio · carga instantánea, todo local</p>
            <div className="flex gap-2 mt-2">
              <span className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg" style={{ background: 'rgba(240,244,255,0.05)', color: MUTED }}><ImageIcon className="w-3.5 h-3.5" /> Imágenes</span>
              <span className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg" style={{ background: 'rgba(240,244,255,0.05)', color: MUTED }}><VideoIcon className="w-3.5 h-3.5" /> Video</span>
              <span className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg" style={{ background: 'rgba(240,244,255,0.05)', color: MUTED }}><Music className="w-3.5 h-3.5" /> Audio</span>
            </div>
            <button onClick={e => { e.stopPropagation(); openLoadModal() }} className="text-xs underline mt-1" style={{ color: AC }}>o cargar un proyecto guardado</button>
          </div>
        ) : (
          <>
            <div className="flex gap-4 items-start">
              {/* Media tray */}
              <div className="w-1/4 shrink-0 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: MUTED }}>Medios</p>
                  <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded border hover:opacity-80" style={{ borderColor: 'rgba(43,122,255,0.3)', color: AC }}><Plus className="w-3 h-3" /> Añadir</button>
                </div>
                {audioAsset && (
                  <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg border text-xs" style={{ borderColor: 'rgba(43,122,255,0.25)', background: 'rgba(43,122,255,0.06)' }}>
                    <Music className="w-3.5 h-3.5 shrink-0" style={{ color: AC }} />
                    <span className="truncate flex-1" style={{ color: TXT }}>{audioAsset.name}</span>
                    <span className="font-mono text-[10px]" style={{ color: MUTED }}>{(audioAsset.duration ?? 0).toFixed(1)}s</span>
                    <button onClick={() => setAudioAssetId(null)} style={{ color: MUTED }}><X className="w-3 h-3" /></button>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2 max-h-[55vh] overflow-y-auto">
                  {assets.filter(a => a.kind !== 'audio').map(a => (
                    <div key={a.id} draggable
                      onDragStart={e => { e.dataTransfer.setData('text/asset', a.id); e.dataTransfer.effectAllowed = 'copy' }}
                      onClick={() => addClipFromAsset(a.id)}
                      className="group relative aspect-square rounded-lg overflow-hidden border cursor-grab active:cursor-grabbing"
                      style={{ borderColor: BORDER, background: '#0d0d14' }} title={`${a.name} · clic o arrastra al timeline`}>
                      {a.url
                        ? (a.kind === 'video'
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <video src={a.url} className="w-full h-full object-cover pointer-events-none" muted />
                          // eslint-disable-next-line @next/next/no-img-element
                          : <img src={a.url} alt={a.name} className="w-full h-full object-cover pointer-events-none" />)
                        : <div className="w-full h-full flex items-center justify-center text-[8px] text-center px-1" style={{ color: MUTED }}>{a.name}</div>}
                      {a.kind === 'video' && <span className="absolute bottom-1 left-1 text-[8px] px-1 rounded" style={{ background: 'rgba(0,0,0,0.7)', color: '#fff' }}>▶ {(a.duration ?? 0).toFixed(0)}s</span>}
                      {a.uploading && <span className="absolute top-1 left-1"><Loader2 className="w-3 h-3 animate-spin text-white" /></span>}
                      {a.uploaded && <span className="absolute top-1 left-1 w-2 h-2 rounded-full" style={{ background: '#22c55e' }} title="subido" />}
                      <button onClick={e => { e.stopPropagation(); removeAsset(a.id) }} className="absolute top-1 right-1 p-1 rounded-md opacity-0 group-hover:opacity-100" style={{ background: 'rgba(0,0,0,0.7)', color: '#f87171' }}><Trash2 className="w-3 h-3" /></button>
                    </div>
                  ))}
                </div>
                <p className="text-[10px]" style={{ color: 'rgba(240,244,255,0.25)' }}>Clic = añadir al final · arrastra a un hueco para insertar</p>
              </div>

              {/* Player */}
              <div className="flex-1 min-w-0 space-y-2">
                <div className="group relative rounded-2xl overflow-hidden bg-black mx-auto"
                  style={{ aspectRatio: aspect === '16:9' ? '16/9' : '9/16', maxHeight: '46vh', width: '100%', maxWidth: aspect === '16:9' ? 'calc(46vh * 16 / 9)' : 'calc(46vh * 9 / 16)' }}>
                  <canvas ref={canvasRef} width={aspect === '16:9' ? 1280 : 720} height={aspect === '16:9' ? 720 : 1280} className="w-full h-full object-contain" />
                  <button onClick={togglePlay} className="absolute inset-0 flex items-center justify-center">
                    <div className="w-14 h-14 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: 'rgba(0,0,0,0.65)' }}>
                      {playing ? <Pause className="w-6 h-6 text-white" /> : <Play className="w-6 h-6 text-white ml-0.5" />}
                    </div>
                  </button>
                  <div className="absolute bottom-3 left-3 text-xs font-mono px-2 py-0.5 rounded" style={{ background: 'rgba(0,0,0,0.6)', color: 'rgba(255,255,255,0.6)' }}>
                    {currentTime.toFixed(1)}s / {dur.toFixed(1)}s · Plano {currentFrame + 1}/{clips.length}
                  </div>
                  <button onClick={fsCanvas} className="absolute bottom-3 right-3 p-1.5 rounded-lg opacity-0 group-hover:opacity-80 hover:opacity-100" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }} title="Pantalla completa"><Maximize2 className="w-3.5 h-3.5" /></button>
                </div>
                <div className="flex items-center justify-center gap-3">
                  <button onClick={togglePlay} className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold" style={{ background: AC, color: '#fff' }}>
                    {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />} {playing ? 'Pausar' : 'Reproducir'}
                  </button>
                </div>
              </div>
            </div>

            {/* Timeline */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: MUTED }}>Timeline</p>
                <div className="flex items-center gap-1">
                  <button onClick={() => setZoom(z => Math.max(1, Math.round((z - 0.2) * 10) / 10))} className="w-6 h-6 rounded border flex items-center justify-center text-xs hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}>−</button>
                  <span className="text-[10px] font-mono w-10 text-center" style={{ color: MUTED }}>{Math.round(zoom * 100)}%</span>
                  <button onClick={() => setZoom(z => Math.min(4, Math.round((z + 0.2) * 10) / 10))} className="w-6 h-6 rounded border flex items-center justify-center text-xs hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}>+</button>
                </div>
              </div>
              <div ref={timelineRef} style={{ overflowX: zoom <= 1 ? 'hidden' : 'auto', scrollbarWidth: 'thin', scrollbarColor: 'rgba(43,122,255,0.35) rgba(240,244,255,0.04)' }}>
                <div style={{ width: zoom <= 1 ? '100%' : totalPx, minWidth: zoom <= 1 ? '100%' : totalPx }}>
                  {/* Seek bar */}
                  <div className="relative flex items-center mb-1 cursor-pointer" style={{ height: 24, minWidth: totalPx }}
                    onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); seekTo(frac * dur) }}
                    onPointerMove={e => { if (e.buttons !== 1) return; const r = e.currentTarget.getBoundingClientRect(); const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); seekTo(frac * dur) }}>
                    <div className="absolute inset-x-0 rounded-full" style={{ top: '50%', transform: 'translateY(-50%)', height: 4, background: 'rgba(240,244,255,0.08)' }}>
                      <div className="absolute h-full rounded-full" style={{ width: `${dur > 0 ? (currentTime / dur) * 100 : 0}%`, background: 'linear-gradient(90deg, rgba(43,122,255,0.4), rgba(43,122,255,0.7))' }} />
                    </div>
                    <div className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full pointer-events-none" style={{ left: `calc(${dur > 0 ? (currentTime / dur) * 100 : 0}% - 7px)`, background: AC, boxShadow: '0 0 8px rgba(43,122,255,0.7)' }} />
                  </div>
                  {/* Thumbnails + insert zones + resize */}
                  <div className="flex gap-0 items-stretch" style={{ minHeight: 54 }}>
                    {clips.map((clip, i) => {
                      const a = assetById.get(clip.assetId)
                      const isActive = currentFrame === i
                      return (
                        <div key={clip.id} className="flex items-stretch">
                          <div
                            onDragOver={e => { if (e.dataTransfer.types.includes('text/asset') || e.dataTransfer.types.includes('text/clip')) { e.preventDefault(); setDragGap(i) } }}
                            onDragLeave={() => setDragGap(g => g === i ? null : g)}
                            onDrop={e => {
                              e.preventDefault(); setDragGap(null)
                              const cidx = e.dataTransfer.getData('text/clip')
                              if (cidx !== '') { moveClip(Number(cidx), i); return }
                              const aid = e.dataTransfer.getData('text/asset'); if (aid) addClipFromAsset(aid, i)
                            }}
                            className="flex-shrink-0 self-stretch rounded transition-all" style={{ width: dragGap === i ? 22 : 8, background: dragGap === i ? 'rgba(34,197,94,0.55)' : 'rgba(240,244,255,0.04)' }} title="Insertar / mover aquí" />
                          <div draggable
                            onDragStart={e => { if (resizeRef.current) { e.preventDefault(); return } setDragClip(i); e.dataTransfer.setData('text/clip', String(i)); e.dataTransfer.effectAllowed = 'move' }}
                            onDragEnd={() => { setDragClip(null); setDragGap(null) }}
                            onClick={() => { setCurrentFrame(i); seekTo(shotStarts[i] ?? 0) }}
                            className="relative flex-shrink-0 rounded-lg overflow-hidden border-2 cursor-grab active:cursor-grabbing transition-all group/thumb"
                            style={{ width: widths[i], height: 54, borderColor: isActive ? AC : 'rgba(240,244,255,0.1)', boxShadow: isActive ? '0 0 12px rgba(43,122,255,0.4)' : 'none', opacity: dragClip === i ? 0.4 : 1 }}>
                            {a?.url
                              ? (a.kind === 'video'
                                ? <video src={a.url} className="w-full h-full object-cover pointer-events-none" muted />
                                // eslint-disable-next-line @next/next/no-img-element
                                : <img src={a.url} alt="" className="w-full h-full object-cover pointer-events-none" />)
                              : <div className="w-full h-full flex items-center justify-center text-[8px] px-1 text-center" style={{ background: '#15151f', color: MUTED }}>{a?.name}</div>}
                            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none" style={{ background: isActive ? 'rgba(43,122,255,0.2)' : 'rgba(0,0,0,0.4)' }}>
                              <span className="text-white text-[9px] font-bold">{i + 1}</span>
                              <span className="text-[8px]" style={{ color: 'rgba(255,255,255,0.7)' }}>{clip.duracion.toFixed(1)}s</span>
                            </div>
                            <button onClick={e => { e.stopPropagation(); deleteClip(i) }} className="absolute top-0.5 right-0.5 p-0.5 rounded opacity-0 group-hover/thumb:opacity-100" style={{ background: 'rgba(0,0,0,0.7)', color: '#f87171' }}><Trash2 className="w-2.5 h-2.5" /></button>
                            <div onPointerDown={e => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); resizeRef.current = { pos: i, startX: e.clientX, startDur: clip.duracion, snap: clipsRef.current, moved: false } }}
                              onPointerMove={e => { const r = resizeRef.current; if (!r) return; const nd = Math.max(0.5, Math.round((r.startDur + (e.clientX - r.startX) / PX) * 10) / 10); if (nd !== clips[r.pos]?.duracion) { r.moved = true; setClipDur(r.pos, nd) } }}
                              onPointerUp={() => { const r = resizeRef.current; if (r?.moved) { setHistory(h => [...h, r.snap].slice(-80)); setFuture([]) } resizeRef.current = null }}
                              onClick={e => e.stopPropagation()}
                              className="absolute top-0 right-0 h-full cursor-ew-resize opacity-0 group-hover/thumb:opacity-100" style={{ width: 8, background: 'linear-gradient(90deg, transparent, rgba(43,122,255,0.8))' }} title="Arrastra para cambiar duración" />
                          </div>
                          {i === clips.length - 1 && (
                            <div
                              onDragOver={e => { if (e.dataTransfer.types.includes('text/asset') || e.dataTransfer.types.includes('text/clip')) { e.preventDefault(); setDragGap(i + 1) } }}
                              onDragLeave={() => setDragGap(g => g === i + 1 ? null : g)}
                              onDrop={e => {
                                e.preventDefault(); setDragGap(null)
                                const cidx = e.dataTransfer.getData('text/clip')
                                if (cidx !== '') { moveClip(Number(cidx), i + 1); return }
                                const aid = e.dataTransfer.getData('text/asset'); if (aid) addClipFromAsset(aid, i + 1)
                              }}
                              className="flex-shrink-0 self-stretch rounded transition-all" style={{ width: dragGap === i + 1 ? 22 : 8, background: dragGap === i + 1 ? 'rgba(34,197,94,0.55)' : 'rgba(240,244,255,0.04)' }} title="Mover / añadir al final" />
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Hidden inputs */}
      <input ref={fileInputRef} type="file" accept="image/*,video/*,audio/*" multiple className="hidden" onChange={e => { if (e.target.files) loadFiles(e.target.files); e.target.value = '' }} />
      <input ref={imgInputRef} type="file" accept="image/*" multiple className="hidden" onChange={e => { if (e.target.files) loadFiles(e.target.files); e.target.value = '' }} />
      <input ref={videoInputRef} type="file" accept="video/*" multiple className="hidden" onChange={e => { if (e.target.files) loadFiles(e.target.files); e.target.value = '' }} />
      <input ref={audioInputRef} type="file" accept="audio/*" className="hidden" onChange={e => { if (e.target.files) loadFiles(e.target.files); e.target.value = '' }} />
      <input ref={jsonInputRef} type="file" accept="application/json,.json" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) loadJSON(f); e.target.value = '' }} />

      {/* Upload prompt */}
      {showUploadPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }}>
          <div className="rounded-2xl border p-6 max-w-md w-full space-y-4" style={{ background: '#0f0f1a', borderColor: BORDER }}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}><CloudUpload className="w-5 h-5" /></div>
              <h3 className="font-bold text-lg">¿Guardar archivos en tu cuenta?</h3>
            </div>
            <p className="text-sm" style={{ color: MUTED }}>
              <b style={{ color: TXT }}>Sí:</b> los archivos se suben en segundo plano y quedan guardados, podrás reabrir el proyecto desde cualquier dispositivo.<br /><br />
              <b style={{ color: TXT }}>No:</b> los archivos solo viven en esta sesión. Si reinicias el navegador se pierden — pero aún podrás guardar el arreglo del proyecto.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => chooseUpload(false)} className="px-4 py-2 rounded-xl border text-sm" style={{ borderColor: BORDER, color: MUTED }}>No, solo esta sesión</button>
              <button onClick={() => chooseUpload(true)} className="px-4 py-2 rounded-xl text-sm font-bold" style={{ background: AC, color: '#fff' }}>Sí, guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* Load project modal */}
      {showLoadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }} onClick={() => setShowLoadModal(false)}>
          <div className="rounded-2xl border p-6 max-w-lg w-full space-y-4" style={{ background: '#0f0f1a', borderColor: BORDER }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Cargar proyecto</h3>
              <button onClick={() => setShowLoadModal(false)} style={{ color: MUTED }}><X className="w-4 h-4" /></button>
            </div>
            <button onClick={() => { setShowLoadModal(false); jsonInputRef.current?.click() }} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm hover:opacity-80" style={{ borderColor: 'rgba(43,122,255,0.3)', color: AC, background: 'rgba(43,122,255,0.05)' }}>
              <FolderOpen className="w-4 h-4" /> Importar archivo .json
            </button>
            <div>
              <p className="text-[10px] font-mono uppercase tracking-wider mb-2" style={{ color: MUTED }}>De tu cuenta</p>
              <div className="space-y-1 max-h-72 overflow-y-auto">
                {accountProjects.length === 0 && <p className="text-xs" style={{ color: MUTED }}>Sin proyectos guardados.</p>}
                {accountProjects.map(p => (
                  <button key={p.id} onClick={() => router.push(`/editor/${p.id}`)} className="w-full text-left flex items-center justify-between px-3 py-2 rounded-lg border hover:opacity-80" style={{ borderColor: BORDER }}>
                    <span className="text-sm truncate" style={{ color: TXT }}>{p.nombre}</span>
                    <span className="text-[10px] font-mono shrink-0 ml-2" style={{ color: MUTED }}>{p.aspectRatio}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
