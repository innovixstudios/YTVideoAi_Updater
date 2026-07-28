'use client'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useLang } from '@/context/LangContext'
import { Language, AspectRatio, ProyectoModo } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { ArrowLeft, Sparkles, Monitor, Smartphone, Loader2, ChevronDown, FileText, Wand2, Clapperboard, Film } from 'lucide-react'
import Link from 'next/link'
import { ESTILOS_BUILTIN, type EstiloNarrador } from '@/lib/prompts-narrador'
import { getAllEstilos, type EstiloVisual } from '@/lib/estilos'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const IDIOMAS = [
  { v: 'es', label: '🇪🇸 ES' },
  { v: 'en', label: '🇬🇧 EN' },
  { v: 'pt', label: '🇧🇷 PT' },
] as const

function fmtDuracion(seg: number) {
  const m = Math.floor(seg / 60)
  const s = seg % 60
  if (m === 0) return `${s}s`
  if (s === 0) return `${m} min`
  return `${m}m ${s}s`
}

export default function NuevoProyectoPage() {
  const { t, lang } = useLang()
  const router = useRouter()
  const [nombre, setNombre] = useState('')
  const [idea, setIdea] = useState('')
  const [duracion, setDuracion] = useState(60)
  const [idioma, setIdioma] = useState<Language>(lang)
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9')
  const [loading, setLoading] = useState(false)
  const [modoInput, setModoInput] = useState<'idea' | 'guion'>('idea')
  const [guionPropio, setGuionPropio] = useState('')
  const [estiloId, setEstiloId] = useState('')
  const [userEstilos, setUserEstilos] = useState<EstiloNarrador[]>([])
  const [showEstiloMenu, setShowEstiloMenu] = useState(false)
  const [modo, setModo] = useState<ProyectoModo>('clasico')
  const [estilosVisuales, setEstilosVisuales] = useState<EstiloVisual[]>(getAllEstilos())
  const [estiloVisualId, setEstiloVisualId] = useState('realista')
  const [assets, setAssets] = useState<{ id: string; nombre: string; alias: string; tipo: string }[]>([])
  const [atQuery, setAtQuery] = useState('')
  const [showAtMenu, setShowAtMenu] = useState(false)
  const [personajeAssetId, setPersonajeAssetId] = useState('')
  const [usarLibreriaAssets, setUsarLibreriaAssets] = useState(false)
  const personajeAssets = assets.filter(a => a.tipo === 'personaje')
  const ideaRef = useRef<HTMLTextAreaElement>(null)

  const userIds = new Set(userEstilos.map(e => e.id))
  const allEstilos: EstiloNarrador[] = [
    ...ESTILOS_BUILTIN.filter(e => !userIds.has(e.id)),
    ...userEstilos,
  ]
  const selectedEstilo = allEstilos.find(e => e.id === estiloId)

  useEffect(() => {
    fetch('/api/prompts-narrador').then(r => r.ok ? r.json() : []).then(setUserEstilos).catch(() => {})
    fetch('/api/assets').then(r => r.ok ? r.json() : []).then(setAssets).catch(() => {})
    fetch('/api/estilos-visuales').then(r => r.ok ? r.json() : []).then(overrides => setEstilosVisuales(getAllEstilos(overrides))).catch(() => {})
  }, [])

  // Auto-adjust duration from the pasted script's word count (avg 130 wpm, within the 120–140 range)
  useEffect(() => {
    if (modoInput !== 'guion') return
    const words = guionPropio.trim().split(/\s+/).filter(Boolean).length
    if (words === 0) return
    const WPM = 130
    const secs = Math.min(3000, Math.max(15, Math.round((words / WPM) * 60 / 15) * 15))
    setDuracion(secs)
  }, [guionPropio, modoInput])

  function handleIdeaChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value
    setIdea(val)
    const pos = e.target.selectionStart ?? val.length
    const before = val.slice(0, pos)
    const match = before.match(/@([\w\-áéíóúüñÁÉÍÓÚÜÑ]*)$/)
    if (match) { setAtQuery(match[1].toLowerCase()); setShowAtMenu(true) }
    else setShowAtMenu(false)
  }

  function insertMention(nombre: string) {
    const el = ideaRef.current
    if (!el) return
    const pos = el.selectionStart ?? idea.length
    const before = idea.slice(0, pos)
    const after = idea.slice(pos)
    const atStart = before.lastIndexOf('@')
    const newVal = before.slice(0, atStart) + `@${nombre} ` + after
    setIdea(newVal)
    setShowAtMenu(false)
    setTimeout(() => { el.focus(); el.setSelectionRange(atStart + nombre.length + 2, atStart + nombre.length + 2) }, 0)
  }

  async function handleCreate() {
    if (!nombre.trim()) return toast.error('Escribe un nombre para el proyecto')
    if (modoInput === 'idea' && !idea.trim()) return toast.error('Escribe la idea del video')
    if (modoInput === 'guion' && !guionPropio.trim()) return toast.error('Pega tu guión')
    if (duracion < 5) return toast.error('Duración mínima: 5 segundos')
    setLoading(true)
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre: nombre.trim(),
        idea: modoInput === 'idea' ? idea.trim() : nombre.trim(),
        duracionSegundos: duracion, idioma, aspectRatio,
        estiloNarrador: estiloId || undefined,
        modo,
        ...(modo === 'veoS' || modo === 'variable' || modo === 'continuidad' || modo === 'drama' ? { estiloVisual: estiloVisualId } : {}),
        ...(modoInput === 'guion' ? { guion: guionPropio.trim() } : {}),
        ...(personajeAssetId ? { personajeAssetId } : {}),
        ...(usarLibreriaAssets ? { usarLibreriaAssets: true } : {}),
      }),
    })
    const data = await res.json()
    setLoading(false)
    if (data.id) router.push(`/proyecto/${data.id}`)
    else apiErrorToast(data.error || t('errorGenerar'))
  }

  const pct = ((duracion - 15) / (3000 - 15)) * 100

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-6xl mx-auto px-8 py-10">

        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Link href="/dashboard" className="flex items-center gap-1.5 text-sm transition-colors"
            style={{ color: MUTED }}
            onMouseEnter={e => (e.currentTarget.style.color = TXT)}
            onMouseLeave={e => (e.currentTarget.style.color = MUTED)}>
            <ArrowLeft className="w-4 h-4" />{t('volver')}
          </Link>
          <div className="h-4 w-px" style={{ background: BORDER }} />
          <p className="text-[10px] font-mono tracking-[0.2em] uppercase" style={{ color: AC }}>— Nuevo proyecto —</p>
        </div>

        {/* Flow mode toggle */}
        <div className="flex gap-2 p-1 rounded-2xl mb-6 max-w-2xl" style={{ background: 'rgba(240,244,255,0.03)', border: `1px solid ${BORDER}` }}>
          {([
            { id: 'clasico' as const, icon: <Clapperboard className="w-4 h-4" />, label: 'Clásico', desc: 'Imágenes + editor propio' },
            { id: 'veoS' as const, icon: <Film className="w-4 h-4" />, label: 'VEO S', desc: 'Fragmentos 8s + video externo' },
            { id: 'variable' as const, icon: <Film className="w-4 h-4" />, label: 'Variable', desc: 'Fragmentos 10-25s según el tema' },
            { id: 'continuidad' as const, icon: <Film className="w-4 h-4" />, label: 'Continuidad', desc: 'Videos largos (10-20+ min), sin acelerar' },
            { id: 'drama' as const, icon: <Film className="w-4 h-4" />, label: 'Drama/Diálogos', desc: 'Guion con actuación — Veo genera video + voz' },
          ]).map(opt => (
            <button key={opt.id} type="button" onClick={() => setModo(opt.id)}
              className="flex-1 flex flex-col items-center gap-0.5 py-2.5 rounded-xl transition-all"
              style={{ background: modo === opt.id ? 'rgba(43,122,255,0.15)' : 'transparent', color: modo === opt.id ? AC : MUTED }}>
              <span className="flex items-center gap-1.5 text-sm font-semibold">{opt.icon}{opt.label}</span>
              <span className="text-[10px]" style={{ color: modo === opt.id ? 'rgba(43,122,255,0.7)' : 'rgba(240,244,255,0.25)' }}>{opt.desc}</span>
            </button>
          ))}
        </div>

        {/* 2-col grid */}
        <div className="grid grid-cols-2 gap-6 items-start">

          {/* ── LEFT: Nombre + Idea ── */}
          <div className="space-y-5">
            <div>
              <h1 className="font-black text-5xl tracking-tighter mb-1" style={{ lineHeight: 0.85 }}>{t('nuevoProyecto')}</h1>
              <p className="text-sm mt-3" style={{ color: MUTED }}>Describe tu idea y configura el video</p>
            </div>

            {/* Nombre */}
            <div className="rounded-2xl border p-5 space-y-2" style={{ background: CARD, borderColor: BORDER }}>
              <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Nombre del proyecto</p>
              <input placeholder="Ej: Historia de traición en familia" value={nombre}
                onChange={e => setNombre(e.target.value)} maxLength={80}
                className="w-full outline-none text-sm font-semibold"
                style={{ background: 'transparent', color: TXT, colorScheme: 'dark' }} />
              <p className="text-xs text-right font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>{nombre.length}/80</p>
            </div>

            {/* Mode toggle */}
            <div className="flex gap-1 p-1 rounded-2xl" style={{ background: 'rgba(240,244,255,0.03)', border: `1px solid ${BORDER}` }}>
              {([
                { id: 'idea' as const, icon: <Wand2 className="w-3.5 h-3.5" />, label: 'Generar con IA' },
                { id: 'guion' as const, icon: <FileText className="w-3.5 h-3.5" />, label: 'Tengo mi guión' },
              ]).map(opt => (
                <button key={opt.id} type="button" onClick={() => setModoInput(opt.id)}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-medium rounded-xl transition-all"
                  style={{ background: modoInput === opt.id ? 'rgba(43,122,255,0.15)' : 'transparent', color: modoInput === opt.id ? AC : MUTED }}>
                  {opt.icon} {opt.label}
                </button>
              ))}
            </div>

            {modoInput === 'idea' ? (
              <div className="rounded-2xl border p-5 flex flex-col relative" style={{ background: CARD, borderColor: BORDER, minHeight: 300 }}>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] mb-3" style={{ color: 'rgba(240,244,255,0.25)' }}>
                  Idea / Concepto del video
                  {assets.length > 0 && <span className="ml-2 normal-case tracking-normal" style={{ color: 'rgba(43,122,255,0.6)' }}>· usa @nombre para mencionar personajes</span>}
                </p>
                <textarea ref={ideaRef} placeholder={t('ideaPlaceholder')} value={idea}
                  onChange={handleIdeaChange}
                  onKeyDown={e => { if (e.key === 'Escape') setShowAtMenu(false) }}
                  className="flex-1 w-full outline-none resize-none text-sm leading-relaxed"
                  style={{ background: 'transparent', color: TXT, colorScheme: 'dark', minHeight: 210 }} />
                {showAtMenu && assets.length > 0 && (() => {
                  const filtered = assets.filter(a => a.nombre.includes(atQuery) || a.alias.toLowerCase().includes(atQuery))
                  if (!filtered.length) return null
                  return (
                    <div className="absolute left-5 right-5 rounded-xl border overflow-hidden z-10 shadow-2xl"
                      style={{ background: '#0f1117', borderColor: 'rgba(43,122,255,0.3)', top: 'calc(100% - 40px)' }}>
                      {filtered.slice(0, 6).map(a => (
                        <button key={a.id} type="button" onMouseDown={e => { e.preventDefault(); insertMention(a.nombre) }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-all hover:opacity-80"
                          style={{ borderBottom: `1px solid ${BORDER}` }}>
                          <span style={{ color: AC }}>@</span>
                          <span style={{ color: TXT }}>{a.nombre}</span>
                          <span className="text-xs" style={{ color: MUTED }}>{a.alias}</span>
                          <span className="ml-auto text-xs" style={{ color: 'rgba(240,244,255,0.2)' }}>{a.tipo}</span>
                        </button>
                      ))}
                    </div>
                  )
                })()}
                <p className="text-xs text-right font-mono mt-2" style={{ color: 'rgba(240,244,255,0.2)' }}>{idea.length} chars</p>
              </div>
            ) : (
              <div className="rounded-2xl border p-5 flex flex-col" style={{ background: CARD, borderColor: BORDER, minHeight: 300 }}>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] mb-3" style={{ color: 'rgba(240,244,255,0.25)' }}>Tu guión</p>
                <textarea placeholder="Pega aquí tu guión completo..." value={guionPropio}
                  onChange={e => setGuionPropio(e.target.value)}
                  className="flex-1 w-full outline-none resize-none text-sm font-mono leading-relaxed"
                  style={{ background: 'transparent', color: TXT, colorScheme: 'dark', minHeight: 210 }} />
                <p className="text-xs text-right font-mono mt-2" style={{ color: 'rgba(240,244,255,0.2)' }}>
                  {guionPropio.trim().split(/\s+/).filter(Boolean).length} palabras
                </p>
              </div>
            )}
          </div>

          {/* ── RIGHT: Config ── */}
          <div className="space-y-5">

            {/* Duración */}
            <div className="rounded-2xl border p-5 space-y-4" style={{ background: CARD, borderColor: BORDER }}>
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
                  Duración
                  {modoInput === 'guion' && <span className="ml-2 normal-case tracking-normal" style={{ color: 'rgba(43,122,255,0.6)' }}>· auto desde tu guión</span>}
                </p>
                <p className="text-xl font-black font-mono" style={{ color: AC }}>
                  {fmtDuracion(duracion)}
                  <span className="text-xs font-normal ml-1.5" style={{ color: MUTED }}>({(duracion/60).toFixed(1)} min)</span>
                </p>
              </div>
              <input type="range" min={15} max={3000} step={15}
                value={duracion} onChange={e => setDuracion(Number(e.target.value))}
                className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                style={{ background: `linear-gradient(to right, ${AC} ${pct}%, rgba(240,244,255,0.08) 0%)`, accentColor: AC }} />
              <div className="flex justify-between text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>
                <span>15s</span><span>5 min</span><span>15 min</span><span>30 min</span><span>50 min</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[30, 60, 90, 180, 300, 600].map(d => (
                  <button key={d} onClick={() => setDuracion(d)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium border transition-all"
                    style={{ borderColor: duracion === d ? AC : BORDER, color: duracion === d ? AC : MUTED, background: duracion === d ? 'rgba(43,122,255,0.1)' : 'transparent' }}>
                    {fmtDuracion(d)}
                  </button>
                ))}
              </div>
              {modoInput === 'guion' && (
                <p className="text-[11px] leading-snug" style={{ color: 'rgba(240,244,255,0.25)' }}>
                  Calculada a 130 palabras/min ({guionPropio.trim().split(/\s+/).filter(Boolean).length} palabras). Podés ajustarla manualmente.
                </p>
              )}
            </div>

            {/* Estilo visual — solo en modo VEO S / Variable, elegido de una vez ya que no hay paso de Imágenes separado */}
            {(modo === 'veoS' || modo === 'variable' || modo === 'continuidad' || modo === 'drama') && (
              <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Estilo visual</p>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {estilosVisuales.map(e => (
                    <button key={e.id} type="button" onClick={() => setEstiloVisualId(e.id)}
                      className="flex flex-col items-center gap-1 p-3 rounded-xl border text-center transition-all"
                      style={{
                        background: estiloVisualId === e.id ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)',
                        borderColor: estiloVisualId === e.id ? AC : BORDER,
                      }}>
                      <span className="text-2xl">{e.emoji}</span>
                      <span className="text-xs font-medium" style={{ color: estiloVisualId === e.id ? AC : MUTED }}>{e.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Mantener personajes/locaciones/props guardados — cuando el guion necesite algo
                que ya existe en Mis Personajes, se reusa (nombre, descripción, e imagen de
                referencia para personajes) en vez de que la IA invente uno nuevo cada vez. */}
            {assets.length > 0 && (
              <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
                  ¿Mantener tus personajes, locaciones y props guardados?
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setUsarLibreriaAssets(true)}
                    className="p-3 rounded-xl border text-left transition-all"
                    style={{ background: usarLibreriaAssets ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: usarLibreriaAssets ? AC : BORDER }}>
                    <p className="text-xs font-semibold" style={{ color: usarLibreriaAssets ? AC : TXT }}>Sí</p>
                    <p className="text-[10px] mt-0.5" style={{ color: MUTED }}>Reusa los que coincidan de Mis Personajes</p>
                  </button>
                  <button type="button" onClick={() => setUsarLibreriaAssets(false)}
                    className="p-3 rounded-xl border text-left transition-all"
                    style={{ background: !usarLibreriaAssets ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: !usarLibreriaAssets ? AC : BORDER }}>
                    <p className="text-xs font-semibold" style={{ color: !usarLibreriaAssets ? AC : TXT }}>No</p>
                    <p className="text-[10px] mt-0.5" style={{ color: MUTED }}>La IA crea personajes nuevos para este proyecto</p>
                  </button>
                </div>
                {usarLibreriaAssets && (
                  <p className="text-[11px] leading-snug" style={{ color: 'rgba(240,244,255,0.25)' }}>
                    Cuando el guion necesite un personaje/locación/prop que ya tengas guardado, se usa tal cual (con @tag e imagen
                    de referencia para personajes) en los prompts de imagen — nada nuevo si no hace falta.
                  </p>
                )}
              </div>
            )}

            {/* Personaje protagonista — reusa un personaje existente de Mis Personajes en vez de que la IA invente uno nuevo */}
            {personajeAssets.length > 0 && (
              <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Personaje protagonista (opcional)</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button type="button" onClick={() => setPersonajeAssetId('')}
                    className="p-3 rounded-xl border text-left transition-all"
                    style={{ background: !personajeAssetId ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: !personajeAssetId ? AC : BORDER }}>
                    <p className="text-xs font-medium italic" style={{ color: !personajeAssetId ? AC : MUTED }}>Ninguno — que la IA lo cree</p>
                  </button>
                  {personajeAssets.map(a => (
                    <button key={a.id} type="button" onClick={() => setPersonajeAssetId(a.id)}
                      className="p-3 rounded-xl border text-left transition-all"
                      style={{ background: personajeAssetId === a.id ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: personajeAssetId === a.id ? AC : BORDER }}>
                      <p className="text-xs font-medium truncate" style={{ color: personajeAssetId === a.id ? AC : TXT }}>@{a.nombre}</p>
                      <p className="text-[10px] truncate" style={{ color: MUTED }}>{a.alias}</p>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] leading-snug" style={{ color: 'rgba(240,244,255,0.25)' }}>
                  Si elegís uno, el guion usa ESE personaje tal cual (misma descripción e imagen) en vez de inventar un protagonista nuevo.
                </p>
              </div>
            )}

            {/* Estilo de historia — solo en modo IA */}
            {modoInput === 'idea' && <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
              <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Estilo de historia</p>
              <div className="relative">
                <button type="button" onClick={() => setShowEstiloMenu(v => !v)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border transition-all"
                  style={{ background: estiloId ? 'rgba(43,122,255,0.06)' : 'rgba(240,244,255,0.03)', borderColor: estiloId ? 'rgba(43,122,255,0.25)' : BORDER, color: estiloId ? TXT : MUTED }}>
                  <span className="flex items-center gap-2.5 text-sm">
                    {selectedEstilo
                      ? <><span className="text-base">{selectedEstilo.emoji}</span><span className="font-medium">{selectedEstilo.nombre}</span></>
                      : <span>Sin estilo específico — IA decide el tono</span>}
                  </span>
                  <ChevronDown className="w-4 h-4 shrink-0" style={{ color: MUTED, transform: showEstiloMenu ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
                </button>
                {showEstiloMenu && (
                  <div className="absolute left-0 right-0 top-full mt-1 rounded-xl border shadow-2xl z-50 py-1 overflow-y-auto"
                    style={{ background: '#0d0d18', borderColor: BORDER, maxHeight: 260 }}>
                    <button type="button" onClick={() => { setEstiloId(''); setShowEstiloMenu(false) }}
                      className="w-full px-4 py-2.5 text-left text-sm hover:opacity-80 italic" style={{ color: MUTED }}>
                      Sin estilo específico
                    </button>
                    <div className="mx-3 my-1 h-px" style={{ background: BORDER }} />
                    {allEstilos.map(e => (
                      <button key={e.id} type="button" onClick={() => { setEstiloId(e.id); setShowEstiloMenu(false) }}
                        className="w-full px-4 py-2.5 text-left flex items-center gap-3 text-sm hover:opacity-80 transition-all"
                        style={{ color: estiloId === e.id ? AC : TXT, background: estiloId === e.id ? 'rgba(43,122,255,0.08)' : 'transparent' }}>
                        <span className="text-base shrink-0">{e.emoji}</span>
                        <div className="min-w-0">
                          <p className="font-medium truncate">{e.nombre}</p>
                          <p className="text-xs truncate mt-0.5" style={{ color: MUTED }}>{e.prompt.slice(0, 65)}...</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {selectedEstilo && (
                <p className="text-xs px-1 leading-relaxed" style={{ color: 'rgba(240,244,255,0.3)' }}>
                  {selectedEstilo.prompt.slice(0, 120)}...
                </p>
              )}
            </div>}

            {/* Idioma + Formato */}
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-2xl border p-4 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Idioma</p>
                <div className="flex flex-col gap-1.5">
                  {IDIOMAS.map(opt => {
                    const active = idioma === opt.v
                    return (
                      <button key={opt.v} onClick={() => setIdioma(opt.v as Language)}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium border transition-all text-left"
                        style={{ borderColor: active ? AC : BORDER, color: active ? AC : MUTED, background: active ? 'rgba(43,122,255,0.12)' : 'transparent' }}>
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="rounded-2xl border p-4 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Formato</p>
                <div className="flex flex-col gap-1.5">
                  {([
                    { v: '16:9' as AspectRatio, icon: <Monitor className="w-3.5 h-3.5" />, label: '16:9 Horizontal' },
                    { v: '9:16' as AspectRatio, icon: <Smartphone className="w-3.5 h-3.5" />, label: '9:16 Vertical' },
                  ]).map(opt => {
                    const active = aspectRatio === opt.v
                    return (
                      <button key={opt.v} onClick={() => setAspectRatio(opt.v)}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all"
                        style={{ borderColor: active ? AC : BORDER, color: active ? AC : MUTED, background: active ? 'rgba(43,122,255,0.12)' : 'transparent' }}>
                        {opt.icon}{opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* CTA */}
            <button onClick={handleCreate}
              disabled={loading || !nombre.trim() || (modoInput === 'idea' ? !idea.trim() : !guionPropio.trim()) || duracion < 5}
              className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-base transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-40"
              style={{ background: AC, color: '#fff', boxShadow: '0 0 40px rgba(43,122,255,0.3)' }}>
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
              {loading ? t('generando') : t('crear')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
