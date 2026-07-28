'use client'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Language, AspectRatio, Lote, LoteIdea, ElevenLabsVoice } from '@/types'
import { Asset } from '@/lib/assets'
import { getAllEstilos, EstiloVisual } from '@/lib/estilos'
import { ESTILOS_BUILTIN, type EstiloNarrador } from '@/lib/prompts-narrador'
import { consumeNdjsonStream } from '@/lib/ndjson-stream'
import { Loader2, Sparkles, Trash2, Play, Zap, RefreshCw, FolderOpen, CheckCircle2, XCircle, X, Mic } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
// `window.framely` itself is declared globally in lib/export-pack.ts (Electron preload bridge) —
// no need to redeclare it here, just use it.

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

type LoteIdeaDraft = { titulo: string; idea: string }

const DURACIONES = [
  { label: '15s (2 planos)', segundos: 16 },
  { label: '1 min (8 planos)', segundos: 64 },
  { label: '1:30 (12 planos)', segundos: 96 },
]

// Probar manual navega a /proyecto/{id} — sin esto, volver a Modo Masivo (Alt+numpad) perdía el
// tema/las ideas ya generadas y revisadas, obligando a regenerar todo (gasta API de nuevo).
// Se persiste en localStorage, no en el servidor: es solo el estado de "estoy armando un lote",
// nada que otro dispositivo/sesión necesite ver.
const STORAGE_KEY = 'framely-masivo-draft'

interface MasivoDraft {
  fase: 'config' | 'ideas' | 'progreso'
  tema: string; cantidad: number; duracionSegundos: number; modo: 'narracion' | 'dialogo'
  idioma: Language; aspectRatio: AspectRatio; estiloVisualId: string; personajeAssetIds: string[]; folderPath: string
  ideas: LoteIdeaDraft[]
  loteId?: string
}

function loadDraft(): MasivoDraft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

export default function MasivoPage() {
  const router = useRouter()
  const [hydrated, setHydrated] = useState(false)
  const [fase, setFase] = useState<'config' | 'ideas' | 'progreso'>('config')

  const [tema, setTema] = useState('')
  const [cantidad, setCantidad] = useState(50)
  const [duracionSegundos, setDuracionSegundos] = useState(64)
  const [modo, setModo] = useState<'narracion' | 'dialogo'>('narracion')
  const [idioma, setIdioma] = useState<Language>('es')
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16')
  const [estilos, setEstilos] = useState<EstiloVisual[]>([])
  const [estiloVisualId, setEstiloVisualId] = useState('realista')
  const [assets, setAssets] = useState<Asset[]>([])
  const [personajeAssetIds, setPersonajeAssetIds] = useState<string[]>([])
  const [personajePickerOpen, setPersonajePickerOpen] = useState(false)
  const [personajeFiltro, setPersonajeFiltro] = useState('')
  const [folderPath, setFolderPath] = useState('')
  // Same "Estilo Narrador" picker a regular VEO S project's guion step offers — built-in presets
  // + whatever the user saved themselves in Configuración → Prompts. Only meaningful for
  // modo 'narracion' (drama always writes a real screenplay regardless of what's picked here).
  const [estiloNarradorId, setEstiloNarradorId] = useState('')
  const [estilosNarrador, setEstilosNarrador] = useState<EstiloNarrador[]>([])

  // Voz de narración — solo aplica a modo === 'narracion' (drama no tiene paso de audio propio,
  // Veo graba la voz en el clip). Sin esto no había forma de generar el audio de cada plano y la
  // exportación reventaba mucho más tarde con un error críptico de path undefined.
  const [ttsProviderLote, setTtsProviderLote] = useState<'elevenlabs' | 'externo'>('elevenlabs')
  const [externoDisponible, setExternoDisponible] = useState(false)
  const [voicesEL, setVoicesEL] = useState<ElevenLabsVoice[]>([])
  const [voicesExt, setVoicesExt] = useState<{ id: string; label: string }[]>([])
  const [loadingVoices, setLoadingVoices] = useState(false)
  const [voiceId, setVoiceId] = useState('')
  const [nombreVoz, setNombreVoz] = useState('')

  useEffect(() => {
    // Polled repeatedly (not just once) and used ONLY to show a live status dot next to "Tu
    // programa" — the button itself must stay pickable regardless, since the user knows their
    // own setup better than a single ping ever could, and the actual wait for the program to
    // come online happens later, during generation (generar-automatico already retries there).
    const checkExterno = () => fetch('/api/external-tts/status').then(r => r.json()).then(d => setExternoDisponible(!!d.available)).catch(() => {})
    checkExterno()
    const externoCheckId = setInterval(checkExterno, 5000)
    return () => clearInterval(externoCheckId)
  }, [])

  async function cargarVoces() {
    setLoadingVoices(true)
    if (ttsProviderLote === 'externo') {
      const res = await fetch('/api/local-tts/voices')
      const data = await res.json()
      const voces = data.externo?.voices ?? []
      setVoicesExt(voces)
      if (!voces.length) toast('No se encontraron voces — el programa no está corriendo ahora, pero podés seguir sin elegir una')
    } else {
      const res = await fetch('/api/elevenlabs/voices')
      if (!res.ok) { toast.error('Error cargando voces. Verificá tu API key de ElevenLabs.'); setLoadingVoices(false); return }
      setVoicesEL(await res.json())
    }
    setLoadingVoices(false)
  }

  function onSelectVoice(id: string) {
    setVoiceId(id)
    if (ttsProviderLote === 'externo') setNombreVoz(voicesExt.find(v => v.id === id)?.label ?? id)
    else setNombreVoz(voicesEL.find(v => v.voice_id === id)?.name ?? id)
  }

  const [generandoIdeas, setGenerandoIdeas] = useState(false)
  const [ideas, setIdeas] = useState<LoteIdeaDraft[]>([])

  const [lote, setLote] = useState<Lote | null>(null)
  const [ejecutando, setEjecutando] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const [progresoTexto, setProgresoTexto] = useState('')
  const [showLog, setShowLog] = useState(false)
  const [logText, setLogText] = useState('')
  // Separate from `ejecutando` on purpose — that one drives the big batch progress banner (with
  // its own Cancel button tied to abortRef), which doesn't apply to these single-idea retries.
  const [retryingItemId, setRetryingItemId] = useState<string | null>(null)
  // Per-idea granular step (creando proyecto/generando guion/dividiendo en planos/generando
  // audio/generando prompts/esperando programas externos) — CONCURRENCY runs 5 ideas at once, so
  // a single shared progresoTexto line can't show what each one is actually doing. Keyed by
  // posición (1-indexed, matches lote.ideas array order).
  const [pasoPorIdea, setPasoPorIdea] = useState<Record<number, string>>({})

  useEffect(() => {
    fetch('/api/assets').then(r => r.ok ? r.json() : []).then((a: Asset[]) => setAssets(a.filter(x => x.tipo === 'personaje'))).catch(() => {})
    fetch('/api/estilos-visuales').then(r => r.ok ? r.json() : []).then(overrides => setEstilos(getAllEstilos(overrides))).catch(() => {})
    fetch('/api/prompts-narrador').then(r => r.ok ? r.json() : []).then((custom: EstiloNarrador[]) => setEstilosNarrador([...ESTILOS_BUILTIN, ...custom])).catch(() => {})

    // Restore whatever was left in progress — including re-fetching a lote already sent to
    // Veo, so the progress panel and its 15s poller pick up right where they left off. A
    // one-time hydration-from-localStorage on mount, not a React-state sync loop — the usual
    // "don't setState in an effect" concern doesn't apply here (empty dep array, runs once).
    const draft = loadDraft()
    if (draft) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFase(draft.fase); setTema(draft.tema); setCantidad(draft.cantidad); setDuracionSegundos(draft.duracionSegundos)
      setModo(draft.modo); setIdioma(draft.idioma); setAspectRatio(draft.aspectRatio); setEstiloVisualId(draft.estiloVisualId)
      setPersonajeAssetIds(draft.personajeAssetIds ?? []); setFolderPath(draft.folderPath); setIdeas(draft.ideas)
      if (draft.loteId) fetch(`/api/masivo/lote/${draft.loteId}`).then(r => r.ok ? r.json() : null).then(l => { if (l?.id) setLote(l) }).catch(() => {})
    }
    setHydrated(true)
  }, [])

  // Saves on every change, once the initial restore above has happened — skipping until
  // `hydrated` avoids overwriting a just-restored draft with the still-blank initial state.
  useEffect(() => {
    if (!hydrated) return
    const draft: MasivoDraft = {
      fase, tema, cantidad, duracionSegundos, modo, idioma, aspectRatio, estiloVisualId, personajeAssetIds, folderPath, ideas,
      ...(lote ? { loteId: lote.id } : {}),
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
  }, [hydrated, fase, tema, cantidad, duracionSegundos, modo, idioma, aspectRatio, estiloVisualId, personajeAssetIds, folderPath, ideas, lote])

  // Poll the watcher tick every 60s while a lote is out with Veo, until it's fully done —
  // each clip takes Veo ~15-25s to render, so checking every 15s was mostly wasted round-trips.
  // A single 1s ticking interval both drives the on-screen countdown AND fires the real check
  // when it reaches 0 (instead of two separate timers that could drift out of sync). A transient
  // failure (dev server restarting, brief network drop) must NOT break the loop — previously an
  // unhandled rejection here just silently dropped that one tick with no indication anything
  // went wrong, and if it kept failing the UI looked permanently stuck.
  const POLL_SECONDS = 60
  const [secondsToNextCheck, setSecondsToNextCheck] = useState(POLL_SECONDS)
  useEffect(() => {
    if (!lote || lote.status !== 'enviado_veo') return
    let consecutiveFailures = 0
    // Guards against a slow tick (importing+exporting a big clip can take well over 60s) still
    // being in flight when the next one would fire — without this, the 60s countdown just kept
    // firing new /api/masivo/procesar calls regardless, and TWO overlapping calls both saw the
    // same idea still 'enviado' and both imported+exported it, producing duplicate videos (one
    // of the two often failing/erroring on a file collision along the way).
    let ticking = false
    const tick = async () => {
      if (ticking) return
      ticking = true
      try {
        const res = await fetch('/api/masivo/procesar', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loteId: lote.id }),
        })
        const data = await res.json()
        if (data.id) { setLote(data); consecutiveFailures = 0 }
      } catch {
        consecutiveFailures++
        // Only surface it after a few misses in a row — one blip is normal, several in a row
        // means something's actually wrong (server down, etc.) and the user should know.
        if (consecutiveFailures === 3) toast.error('No se pudo conectar para revisar el progreso — reintentando cada minuto')
      } finally {
        ticking = false
      }
    }
    tick()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSecondsToNextCheck(POLL_SECONDS)
    const id = setInterval(() => {
      setSecondsToNextCheck(s => {
        if (s <= 1) { tick(); return POLL_SECONDS }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lote?.id, lote?.status])

  // Refreshes while the panel is open AND something is actually happening — no point polling a
  // log file that stopped changing once the lote is just sitting idle waiting for clips.
  useEffect(() => {
    if (!showLog || !lote) return
    const fetchLog = () => fetch(`/api/masivo/lote/${lote.id}/log`).then(r => r.text()).then(setLogText).catch(() => {})
    fetchLog()
    if (!ejecutando) return
    const id = setInterval(fetchLog, 3000)
    return () => clearInterval(id)
  }, [showLog, lote, ejecutando])

  async function generarIdeas() {
    if (!tema.trim()) return toast.error('Describí el tema/dirección general')
    setGenerandoIdeas(true)
    const res = await fetch('/api/masivo/ideas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tema, cantidad, idioma }),
    })
    const data = await res.json()
    setGenerandoIdeas(false)
    if (data.ideas) {
      setIdeas(data.ideas)
      setFase('ideas')
    } else {
      toast.error(data.error || 'Error al generar ideas')
    }
  }

  function eliminarIdea(i: number) {
    setIdeas(prev => prev.filter((_, idx) => idx !== i))
  }

  function editarIdea(i: number, field: 'titulo' | 'idea', value: string) {
    setIdeas(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: value } : it))
  }

  async function crearLote() {
    if (!folderPath.trim()) { toast.error('Falta la carpeta donde Veo va a guardar los clips'); return null }
    // ElevenLabs has no "current default" concept — a real voice must be picked. "Tu programa"
    // (externo) can already have its own default engine+voice set in its own UI, so leaving this
    // blank there is valid — it just means "use whatever it's already set to".
    if (modo === 'narracion' && ttsProviderLote === 'elevenlabs' && !voiceId) { toast.error('Elegí una voz de ElevenLabs'); return null }
    const res = await fetch('/api/masivo/crear-lote', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modo, duracionSegundos, estiloVisual: estiloVisualId, personajeAssetIds, idioma, aspectRatio, folderPath, ideas,
        ...(modo === 'narracion' ? { voiceId, nombreVoz, ttsProvider: ttsProviderLote, estiloNarradorId } : {}),
      }),
    })
    const data = await res.json()
    if (!data.id) { toast.error(data.error || 'Error al crear el lote'); return null }
    return data as Lote
  }

  // Manual — creates just the FIRST idea as a real project and drops you into the normal
  // step-by-step UI to check that style/personajes/ritmo look right before trusting Automático.
  async function probarManual() {
    if (!ideas.length) return toast.error('No hay ideas')
    const res = await fetch('/api/projects', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre: ideas[0].titulo, idea: ideas[0].idea, duracionSegundos, idioma, aspectRatio,
        modo: modo === 'dialogo' ? 'drama' : 'veoS',
        estiloVisual: estiloVisualId,
      }),
    })
    const data = await res.json()
    if (data.id) router.push(`/proyecto/${data.id}`)
    else toast.error(data.error || 'Error al crear el proyecto')
  }

  // Shared by the initial "Automático" run AND "Reintentar idea" — the latter just resets one
  // idea back to 'pendiente' server-side first, then re-runs this against the SAME lote.id (never
  // crearLote() again, which would spin up a brand new lote/folder for what should be a resume).
  async function ejecutarGeneracion(loteId: string) {
    setEjecutando(true)
    setFase('progreso')
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const res = await fetch('/api/masivo/generar-automatico', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loteId }),
        signal: controller.signal,
      })
      await consumeNdjsonStream(res, ev => {
        if (ev.type === 'progress') {
          setProgresoTexto(`Idea ${ev.idea}/${ev.total} — ${ev.status}`)
          setPasoPorIdea(prev => ({ ...prev, [ev.idea as number]: ev.status as string }))
          // The server writes each idea's estado (pendiente → proyecto_creado → prompts_listos
          // → ...) to the lote file as it goes — refetch here so the list below actually moves
          // instead of sitting frozen on "pendiente" until the whole batch finishes.
          fetch(`/api/masivo/lote/${loteId}`).then(r => r.ok ? r.json() : null).then(l => { if (l?.id) setLote(l) }).catch(() => {})
        }
        else if (ev.type === 'idea_error') toast.error(`Idea ${ev.idea}: ${ev.error}`)
        else if (ev.type === 'error') toast.error(String(ev.error))
        else if (ev.type === 'cancelled') { setLote(ev.lote as Lote); toast('Generación cancelada — las ideas ya terminadas quedaron guardadas') }
        else if (ev.type === 'done') { setLote(ev.lote as Lote); toast.success('Prompts enviados a Veo — ahora esperando los clips en la carpeta') }
      })
      const fresh = await (await fetch(`/api/masivo/lote/${loteId}`)).json()
      if (fresh.id) setLote(fresh)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        toast('Generación cancelada')
      } else {
        toast.error('Error en la generación automática: ' + String(e))
      }
    }
    abortRef.current = null
    setEjecutando(false)
  }

  async function generarAutomatico() {
    const nuevoLote = await crearLote()
    if (!nuevoLote) return
    setLote(nuevoLote)
    await ejecutarGeneracion(nuevoLote.id)
  }

  // Full redo — deletes the partial project and starts over from guion. Used when there's no
  // project yet, or the failure happened before fragmentos existed (errorFase 'guion' or unset).
  async function reintentarIdea(itemId: string) {
    if (!lote) return
    const res = await fetch(`/api/masivo/lote/${lote.id}/reintentar-idea`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemId }),
    })
    const data = await res.json()
    if (!res.ok) { toast.error(data.error || 'No se pudo reintentar'); return }
    setLote(data as Lote)
    await ejecutarGeneracion(lote.id)
  }

  // Resumes from the audio step onward — guion/planos ya existen, no se rehacen. Deja la idea en
  // 'prompts_listos'; falta un "Reenviar a Veo" (o correr Automático de nuevo) para que se numere
  // y se mande.
  async function reintentarAudio(itemId: string) {
    if (!lote) return
    setRetryingItemId(itemId)
    try {
      const res = await fetch(`/api/masivo/lote/${lote.id}/reintentar-audio`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemId }),
      })
      const data = await res.json()
      if (!res.ok) { toast.error(data.error || 'No se pudo reintentar el audio'); return }
      setLote(data as Lote)
      toast.success('Audio y prompts listos — ahora "Reenviar a Veo" para mandarlos')
    } finally {
      setRetryingItemId(null)
    }
  }

  // Retries just the import+export step for one idea — for when the clips are already in the
  // carpeta but ffmpeg/import failed (missing file, etc). Doesn't wait for the next watcher tick.
  async function reintentarExportar(itemId: string) {
    if (!lote) return
    setRetryingItemId(itemId)
    try {
      const res = await fetch(`/api/masivo/lote/${lote.id}/reintentar-exportar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemId }),
      })
      const data = await res.json()
      if (!res.ok) { toast.error(data.error || 'No se pudo reintentar la exportación'); return }
      setLote(data as Lote)
      toast.success('Exportación completada')
    } finally {
      setRetryingItemId(null)
    }
  }

  async function reenviarAVeo() {
    if (!lote) return
    const res = await fetch(`/api/masivo/lote/${lote.id}/reenviar-veo`, { method: 'POST' })
    const data = await res.json()
    if (!res.ok) { toast.error(data.error || 'No se pudo reenviar'); return }
    setLote(data as Lote)
    toast.success('Reenviado al controlador de Veo Studio')
  }

  function cancelarAutomatico() {
    abortRef.current?.abort()
  }

  async function elegirCarpeta() {
    if (!window.framely) { toast.error('Elegir carpeta solo está disponible en la app de escritorio'); return }
    const dir = await window.framely.fs.pickFolder()
    if (dir) setFolderPath(dir)
  }

  // For ideas stuck forever in "enviado" (waiting on a clip that's never going to show up in the
  // folder — Veo failed silently, wrong filename, etc.) — marks them cancelled so the lote stops
  // polling and the user can exit or start a new one instead of watching a spinner indefinitely.
  async function cancelarEspera() {
    if (!lote) return
    const res = await fetch(`/api/masivo/lote/${lote.id}/cancelar`, { method: 'POST' })
    if (res.ok) {
      setLote(await res.json())
      toast('Espera cancelada — las ideas sin exportar quedaron marcadas como error')
    } else {
      toast.error('No se pudo cancelar')
    }
  }

  // Real character-bank photos only make sense for Diálogos/Drama (Narración has no on-screen
  // cast, it's just voiceover) with a photoreal estilo — a cartoon/anime/stickman style reinvents
  // every character anyway regardless of what's picked here. See EstiloVisual.esRealista.
  const estiloActual = estilos.find(e => e.id === estiloVisualId)
  const mostrarPersonajes = modo === 'dialogo' && !!estiloActual?.esRealista
  const assetsFiltrados = assets.filter(a => a.alias.toLowerCase().includes(personajeFiltro.toLowerCase()))

  return (
    <div className="min-h-screen px-8 py-10" style={{ background: BG, color: TXT }}>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-1" style={{ color: AC }}>— Modo Masivo —</p>
            <h1 className="font-black text-3xl tracking-tighter">Creador en lote</h1>
          </div>
          <div className="flex items-center gap-2">
            {lote?.status === 'enviado_veo' && (
              <button onClick={cancelarEspera}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80"
                style={{ borderColor: 'rgba(239,68,68,0.35)', color: '#ef4444', background: 'rgba(239,68,68,0.08)' }}>
                <X className="w-3.5 h-3.5" /> Cancelar espera
              </button>
            )}
            {fase !== 'config' && (
              <button onClick={() => { localStorage.removeItem(STORAGE_KEY); setFase('config'); setIdeas([]); setLote(null) }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80"
                style={{ borderColor: BORDER, color: MUTED }}>
                <RefreshCw className="w-3.5 h-3.5" /> Empezar de nuevo
              </button>
            )}
            <button onClick={() => router.push('/dashboard')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80"
              style={{ borderColor: BORDER, color: MUTED }}>
              <X className="w-3.5 h-3.5" /> Salir
            </button>
          </div>
        </div>

        {fase === 'config' && (
          <div className="space-y-5">
            <div className="rounded-2xl border p-5 space-y-4" style={{ background: CARD, borderColor: BORDER }}>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>Duración de cada video</p>
                <div className="grid grid-cols-3 gap-2">
                  {DURACIONES.map(d => (
                    <button key={d.segundos} onClick={() => setDuracionSegundos(d.segundos)}
                      className="p-3 rounded-xl border text-sm font-medium transition-all"
                      style={{ background: duracionSegundos === d.segundos ? 'rgba(43,122,255,0.1)' : 'transparent', borderColor: duracionSegundos === d.segundos ? AC : BORDER, color: duracionSegundos === d.segundos ? AC : MUTED }}>
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>Narración o diálogos</p>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setModo('narracion')} className="p-3 rounded-xl border text-sm font-medium transition-all"
                    style={{ background: modo === 'narracion' ? 'rgba(43,122,255,0.1)' : 'transparent', borderColor: modo === 'narracion' ? AC : BORDER, color: modo === 'narracion' ? AC : MUTED }}>
                    Narración (VEO S)
                  </button>
                  <button onClick={() => setModo('dialogo')} className="p-3 rounded-xl border text-sm font-medium transition-all"
                    style={{ background: modo === 'dialogo' ? 'rgba(43,122,255,0.1)' : 'transparent', borderColor: modo === 'dialogo' ? AC : BORDER, color: modo === 'dialogo' ? AC : MUTED }}>
                    Diálogos (Drama)
                  </button>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>Estilo visual</p>
                <div className="flex flex-wrap gap-2">
                  {estilos.map(e => (
                    <button key={e.id} onClick={() => setEstiloVisualId(e.id)}
                      className="px-3 py-1.5 rounded-xl border text-xs font-medium transition-all"
                      style={{ background: estiloVisualId === e.id ? 'rgba(43,122,255,0.1)' : 'transparent', borderColor: estiloVisualId === e.id ? AC : BORDER, color: estiloVisualId === e.id ? AC : MUTED }}>
                      {e.emoji} {e.label}
                    </button>
                  ))}
                </div>
              </div>

              {mostrarPersonajes && (
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>Personajes (opcional)</p>
                  <button onClick={() => setPersonajePickerOpen(true)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
                    style={{ background: personajeAssetIds.length ? 'rgba(43,122,255,0.1)' : 'transparent', borderColor: personajeAssetIds.length ? AC : BORDER, color: personajeAssetIds.length ? AC : MUTED }}>
                    {personajeAssetIds.length
                      ? `${personajeAssetIds.length} personaje${personajeAssetIds.length === 1 ? '' : 's'} seleccionado${personajeAssetIds.length === 1 ? '' : 's'}`
                      : 'Elegir personajes del banco'}
                  </button>
                  <p className="text-[10px] mt-1.5" style={{ color: 'rgba(240,244,255,0.25)' }}>
                    La IA usa (uno, varios, o ninguno) de los que elijas acá según lo que necesite cada historia — no inventa personajes nuevos si alguno de estos ya calza.
                  </p>
                </div>
              )}

              {modo === 'narracion' && (
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>Estilo de guion</p>
                  <select value={estiloNarradorId} onChange={e => setEstiloNarradorId(e.target.value)}
                    className="w-full h-9 px-2 rounded-lg border text-sm" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
                    <option value="">Por defecto (sin estilo particular)</option>
                    {estilosNarrador.map(e => (
                      <option key={e.id} value={e.id}>{e.emoji} {e.nombre}</option>
                    ))}
                  </select>
                  <p className="text-[10px] mt-1 mb-4" style={{ color: 'rgba(240,244,255,0.25)' }}>
                    Mismo estilo de narrador que en un proyecto normal — controla el tono/voz del guion, no el estilo visual.
                  </p>
                </div>
              )}

              {modo === 'narracion' && (
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>
                    <Mic className="w-3 h-3 inline mr-1" /> Voz de narración
                  </p>
                  <div className="flex gap-2 mb-2">
                    {(['elevenlabs', 'externo'] as const).map(prov => (
                      <button key={prov} type="button"
                        onClick={() => { setTtsProviderLote(prov); setVoiceId(''); setNombreVoz(''); setVoicesEL([]); setVoicesExt([]) }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all"
                        style={{ background: ttsProviderLote === prov ? 'rgba(43,122,255,0.1)' : 'transparent', borderColor: ttsProviderLote === prov ? AC : BORDER, color: ttsProviderLote === prov ? AC : MUTED }}>
                        {prov === 'elevenlabs' ? 'ElevenLabs' : (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" title={externoDisponible ? 'Detectado' : 'No detectado'}
                              style={{ background: externoDisponible ? '#22c55e' : '#ef4444' }} />
                            Tu programa
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                  {ttsProviderLote === 'externo' && !externoDisponible && (
                    <p className="text-[10px] mb-2" style={{ color: 'rgba(240,244,255,0.3)' }}>
                      No se detecta corriendo ahora — igual podés seguir. Si no está abierto cuando llegue el momento de generar, Framely espera y avisa en pantalla.
                    </p>
                  )}
                  {(ttsProviderLote === 'externo' ? voicesExt.length === 0 : voicesEL.length === 0) ? (
                    <div className="space-y-1.5">
                      <button onClick={cargarVoces} disabled={loadingVoices} type="button"
                        className="flex items-center gap-2 px-3 h-9 rounded-lg border text-sm transition-all hover:opacity-80 disabled:opacity-50"
                        style={{ borderColor: BORDER, color: MUTED }}>
                        {loadingVoices ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
                        {loadingVoices ? 'Cargando...' : 'Cargar voces'}
                      </button>
                      {ttsProviderLote === 'externo' && (
                        <p className="text-[10px]" style={{ color: 'rgba(240,244,255,0.25)' }}>
                          Opcional — si no elegís ninguna, se usa la voz/motor que ya tengas por defecto en tu programa.
                        </p>
                      )}
                    </div>
                  ) : (
                    <select value={voiceId} onChange={e => onSelectVoice(e.target.value)}
                      className="w-full h-9 px-2 rounded-lg border text-sm" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
                      <option value="">Elegí una voz...</option>
                      {ttsProviderLote === 'externo'
                        ? voicesExt.map(v => <option key={v.id} value={v.id}>{v.label}</option>)
                        : voicesEL.map(v => <option key={v.voice_id} value={v.voice_id}>{v.name}</option>)}
                    </select>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-1" style={{ color: MUTED }}>Idioma</p>
                  <select value={idioma} onChange={e => setIdioma(e.target.value as Language)}
                    className="w-full h-9 px-2 rounded-lg border text-sm" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
                    <option value="es">Español</option><option value="en">English</option><option value="pt">Português</option>
                  </select>
                </div>
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-1" style={{ color: MUTED }}>Formato</p>
                  <select value={aspectRatio} onChange={e => setAspectRatio(e.target.value as AspectRatio)}
                    className="w-full h-9 px-2 rounded-lg border text-sm" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}>
                    <option value="9:16">Vertical 9:16</option><option value="16:9">Horizontal 16:9</option>
                  </select>
                </div>
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-1" style={{ color: MUTED }}>Cantidad de ideas</p>
                  <input type="number" min={1} max={300} value={cantidad} onChange={e => setCantidad(Number(e.target.value))}
                    className="w-full h-9 px-2 rounded-lg border text-sm" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }} />
                </div>
              </div>

              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>
                  <FolderOpen className="w-3 h-3 inline mr-1" /> Carpeta donde Veo Studio guarda los clips
                </p>
                <div className="flex gap-2">
                  <input placeholder="C:\Users\...\Veo\clips" value={folderPath} onChange={e => setFolderPath(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg border text-sm font-mono" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }} />
                  <button type="button" onClick={elegirCarpeta}
                    className="flex items-center gap-1.5 px-3 h-9 rounded-lg border text-sm shrink-0 transition-all hover:opacity-80"
                    style={{ borderColor: BORDER, color: MUTED }}>
                    <FolderOpen className="w-3.5 h-3.5" /> Elegir carpeta
                  </button>
                </div>
                <p className="text-[10px] mt-1" style={{ color: 'rgba(240,244,255,0.25)' }}>Adentro se crea una subcarpeta &quot;export&quot; con los videos ya armados, nombrados por título.</p>
              </div>

              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.15em] mb-2" style={{ color: MUTED }}>Tema / dirección general</p>
                <textarea placeholder="Ej: historias de traición y venganza en primera persona, tono dramático..." value={tema} onChange={e => setTema(e.target.value)}
                  rows={4} className="w-full px-3 py-2 rounded-lg border text-sm resize-none" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }} />
              </div>
            </div>

            <button onClick={generarIdeas} disabled={generandoIdeas}
              className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
              style={{ background: AC, color: '#fff' }}>
              {generandoIdeas ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generandoIdeas ? 'Generando ideas...' : `Generar ${cantidad} ideas`}
            </button>
          </div>
        )}

        {fase === 'ideas' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm" style={{ color: MUTED }}><strong style={{ color: TXT }}>{ideas.length}</strong> ideas generadas</p>
              <button onClick={() => setFase('config')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs" style={{ borderColor: BORDER, color: MUTED }}>
                <RefreshCw className="w-3.5 h-3.5" /> Volver a config
              </button>
            </div>

            <div className="rounded-2xl border overflow-hidden divide-y max-h-[50vh] overflow-y-auto" style={{ borderColor: BORDER }}>
              {ideas.map((it, i) => (
                <div key={i} className="p-3 space-y-1.5" style={{ background: CARD, borderColor: BORDER }}>
                  <div className="flex items-center gap-2">
                    <input value={it.titulo} onChange={e => editarIdea(i, 'titulo', e.target.value)}
                      className="flex-1 bg-transparent text-sm font-semibold outline-none" style={{ color: TXT }} />
                    <button onClick={() => eliminarIdea(i)} className="p-1 rounded-lg" style={{ color: MUTED }}><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  <textarea value={it.idea} onChange={e => editarIdea(i, 'idea', e.target.value)} rows={2}
                    className="w-full bg-transparent text-xs resize-none outline-none" style={{ color: MUTED }} />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button onClick={probarManual}
                className="flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm border transition-all hover:opacity-80"
                style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                <Play className="w-4 h-4" /> Probar manual (1 video)
              </button>
              <button onClick={generarAutomatico} disabled={ejecutando}
                className="flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: AC, color: '#fff' }}>
                {ejecutando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                {ejecutando ? 'Procesando...' : `Automático — generar las ${ideas.length}`}
              </button>
            </div>
          </div>
        )}

        {fase === 'progreso' && lote && (
          <div className="space-y-4">
            {ejecutando && (
              <div className="rounded-xl border p-4 flex items-center gap-3" style={{ background: CARD, borderColor: BORDER }}>
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: AC }} />
                <p className="text-sm flex-1" style={{ color: TXT }}>{progresoTexto || 'Arrancando...'}</p>
                <button onClick={cancelarAutomatico}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
                  style={{ borderColor: 'rgba(239,68,68,0.35)', color: '#ef4444', background: 'rgba(239,68,68,0.08)' }}>
                  <X className="w-3.5 h-3.5" /> Cancelar
                </button>
              </div>
            )}
            {!ejecutando && lote.status === 'enviado_veo' && (
              <div className="rounded-xl border p-4 flex items-center justify-between gap-3" style={{ background: 'rgba(34,197,94,0.06)', borderColor: 'rgba(34,197,94,0.2)' }}>
                <div>
                  <p className="text-sm font-semibold" style={{ color: '#22c55e' }}>Prompts enviados a Veo — esperando los clips</p>
                  <p className="text-xs mt-1" style={{ color: MUTED }}>Revisando la carpeta cada minuto. Dejá esta pestaña abierta.</p>
                </div>
                <div className="shrink-0 text-center px-3 py-1.5 rounded-lg" style={{ background: 'rgba(240,244,255,0.04)' }}>
                  <p className="font-mono font-bold text-lg tabular-nums" style={{ color: '#22c55e' }}>{secondsToNextCheck}s</p>
                  <p className="text-[9px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.3)' }}>próxima revisión</p>
                </div>
              </div>
            )}
            {lote.status === 'completado' && (
              <div className="rounded-xl border p-4" style={{ background: 'rgba(34,197,94,0.06)', borderColor: 'rgba(34,197,94,0.2)' }}>
                <p className="text-sm font-semibold" style={{ color: '#22c55e' }}>Lote completo</p>
              </div>
            )}

            <div className="flex gap-2">
              <button onClick={() => setShowLog(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
                style={{ borderColor: BORDER, color: MUTED }}>
                Ver log
              </button>
              {/* Visible whenever there's SOMETHING ready to go to Veo — not just after a
                  successful send (lote.status === 'enviado_veo'), since a run that got
                  interrupted (app closed/rebuilt mid-generation) can leave ideas sitting at
                  'prompts_listos' forever with the lote status never advancing past 'generando'. */}
              {!ejecutando && lote.ideas.some(i => ['prompts_listos', 'enviado', 'exportado'].includes(i.estado)) && (
                <button onClick={reenviarAVeo}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
                  style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                  <RefreshCw className="w-3.5 h-3.5" /> Reenviar a Veo
                </button>
              )}
            </div>

            <div className="rounded-2xl border overflow-hidden divide-y" style={{ borderColor: BORDER }}>
              {lote.ideas.map((item, idx) => (
                <IdeaRow key={item.id} item={item} pasoActual={pasoPorIdea[idx + 1]}
                  onRetry={() => reintentarIdea(item.id)}
                  onRetryAudio={() => reintentarAudio(item.id)}
                  onRetryExport={() => reintentarExportar(item.id)}
                  retrying={ejecutando || retryingItemId === item.id}
                  // videosDir siempre termina en "...\videos" — export/ es su carpeta hermana.
                  exportDir={lote.videosDir.replace(/[\\/]videos$/, m => m[0] + 'export')} />
              ))}
            </div>
          </div>
        )}
      </div>

      <Dialog open={showLog} onOpenChange={setShowLog}>
        <DialogContent className="max-w-2xl" style={{ background: '#0f0f18', borderColor: BORDER, color: TXT }}>
          <DialogHeader>
            <DialogTitle style={{ color: TXT }}>Log del lote</DialogTitle>
          </DialogHeader>
          <pre className="rounded-xl border p-3 text-[10px] font-mono overflow-auto max-h-[60vh] whitespace-pre-wrap"
            style={{ background: '#050508', borderColor: BORDER, color: 'rgba(240,244,255,0.6)' }}>
            {logText || 'Sin log todavía.'}
          </pre>
        </DialogContent>
      </Dialog>

      <Dialog open={personajePickerOpen} onOpenChange={setPersonajePickerOpen}>
        <DialogContent className="max-w-3xl" style={{ background: '#0f0f18', borderColor: BORDER, color: TXT }}>
          <DialogHeader>
            <DialogTitle style={{ color: TXT }}>Elegir personajes ({personajeAssetIds.length} seleccionados)</DialogTitle>
          </DialogHeader>
          <input value={personajeFiltro} onChange={e => setPersonajeFiltro(e.target.value)}
            placeholder="Buscar por nombre..."
            className="w-full h-9 px-3 rounded-lg border text-sm outline-none"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }} />
          <div className="flex gap-2 text-xs">
            <button onClick={() => setPersonajeAssetIds(assetsFiltrados.map(a => a.id))}
              className="px-2.5 py-1 rounded-lg border transition-all hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}>
              Seleccionar {assetsFiltrados.length === assets.length ? 'todos' : 'visibles'}
            </button>
            <button onClick={() => setPersonajeAssetIds([])}
              className="px-2.5 py-1 rounded-lg border transition-all hover:opacity-80" style={{ borderColor: BORDER, color: MUTED }}>
              Limpiar selección
            </button>
          </div>
          {assets.length === 0 ? (
            <p className="text-sm py-6 text-center" style={{ color: MUTED }}>No tenés personajes guardados todavía — creálos o importalos en Mis Personajes.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[50vh] overflow-y-auto pr-1">
              {assetsFiltrados.map(a => {
                const selected = personajeAssetIds.includes(a.id)
                const tags = [a.edad, a.genero, a.etnia, a.nivelEconomico].filter(Boolean).join(' · ')
                return (
                  <button key={a.id} type="button"
                    onClick={() => setPersonajeAssetIds(prev => selected ? prev.filter(id => id !== a.id) : [...prev, a.id])}
                    className="flex flex-col items-start gap-0.5 px-3 py-2 rounded-xl border text-left transition-all"
                    style={{ background: selected ? 'rgba(43,122,255,0.12)' : 'rgba(240,244,255,0.02)', borderColor: selected ? AC : BORDER }}>
                    <span className="text-sm font-semibold truncate w-full" style={{ color: selected ? AC : TXT }}>@{a.nombre}</span>
                    {tags && <span className="text-[10px] truncate w-full" style={{ color: MUTED }}>{tags}</span>}
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex justify-end">
            <button onClick={() => setPersonajePickerOpen(false)}
              className="px-4 py-2 rounded-xl text-sm font-semibold transition-all hover:opacity-90" style={{ background: AC, color: '#fff' }}>
              Listo
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const ESTADO_LABEL: Record<LoteIdea['estado'], string> = {
  pendiente: 'En cola, todavía no arrancó',
  proyecto_creado: 'Guion y planos listos — generando audio y prompts...',
  prompts_listos: 'Audio ✓ · Prompts ✓ — esperando enviarse a Veo',
  enviado: 'Audio ✓ · Video enviado a Veo — esperando los clips en la carpeta',
  exportado: 'Audio ✓ · Video ✓ — completo',
  error: 'Error',
}

function RetryButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: React.ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium shrink-0 transition-all hover:opacity-80 disabled:opacity-40"
      style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
      <RefreshCw className="w-3.5 h-3.5" /> {children}
    </button>
  )
}

function IdeaRow({ item, pasoActual, onRetry, onRetryAudio, onRetryExport, retrying, exportDir }: {
  item: LoteIdea; pasoActual?: string
  onRetry: () => void; onRetryAudio: () => void; onRetryExport: () => void
  retrying: boolean
  exportDir: string
}) {
  const icon = item.estado === 'exportado' ? <CheckCircle2 className="w-4 h-4" style={{ color: '#22c55e' }} />
    : item.estado === 'error' ? <XCircle className="w-4 h-4" style={{ color: '#ef4444' }} />
    : item.estado === 'pendiente' ? <div className="w-4 h-4 rounded-full border" style={{ borderColor: BORDER }} />
    : <Loader2 className="w-4 h-4 animate-spin" style={{ color: AC }} />
  // While still being actively built (estado hasn't reached prompts_listos yet), show the
  // granular step being worked on right now instead of the coarse "generando prompts..." label —
  // that's the exact "por qué paso va" the user needs (guion/planos/audio/esperando programas).
  const enProceso = item.estado === 'pendiente' || item.estado === 'proyecto_creado'
  const label = enProceso && pasoActual ? pasoActual : ESTADO_LABEL[item.estado]
  return (
    <div className="p-3 flex items-center gap-3" style={{ background: CARD }}>
      {icon}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate" style={{ color: TXT }}>{item.titulo}</p>
        <p className="text-[10px] font-mono" style={{ color: item.estado === 'error' ? '#ef4444' : 'rgba(240,244,255,0.3)' }}>
          {label}{item.startIndex !== undefined ? ` · planos #${item.startIndex}-${item.endIndex}` : ''}{item.error ? ` · ${item.error}` : ''}
        </p>
      </div>
      {/* Different retry action depending on WHERE it actually failed — no reason to redo guion
          and audio again just because export choked on a missing file, or vice versa. */}
      {item.estado === 'error' && (
        item.errorFase === 'export' ? (
          <RetryButton onClick={onRetryExport} disabled={retrying}>Reintentar exportar</RetryButton>
        ) : item.errorFase === 'audio' || item.errorFase === 'prompts' ? (
          <RetryButton onClick={onRetryAudio} disabled={retrying}>Reintentar audio</RetryButton>
        ) : (
          <RetryButton onClick={onRetry} disabled={retrying}>Reintentar</RetryButton>
        )
      )}
      {item.estado === 'exportado' && item.exportFilename && (
        <div className="flex gap-1.5 shrink-0">
          <button
            onClick={() => window.framely?.shell?.showItemInFolder(`${exportDir}\\${item.exportFilename}`)}
            title="Abrir carpeta"
            className="flex items-center justify-center w-8 h-8 rounded-xl border transition-all hover:opacity-80"
            style={{ borderColor: BORDER, color: MUTED }}>
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => window.framely?.shell?.openPath(`${exportDir}\\${item.exportFilename}`)}
            title="Reproducir"
            className="flex items-center justify-center w-8 h-8 rounded-xl border transition-all hover:opacity-80"
            style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
            <Play className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
