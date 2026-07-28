'use client'
import { useState, useEffect, useRef } from 'react'
import { useLang } from '@/context/LangContext'
import { Proyecto, Paso1Data, Personaje, Locacion } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import {
  Sparkles, CheckCircle, Copy, ChevronRight, RefreshCw,
  User, MapPin, Package, FileText, List, Loader2,
  ChevronDown, RotateCcw, Wand2, Upload, Save, Download
} from 'lucide-react'
import { ESTILOS_BUILTIN, type EstiloNarrador } from '@/lib/prompts-narrador'
import { EstiloVisual, getEstilo, getAllEstilos } from '@/lib/estilos'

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

function CopyBtn({ text }: { text: string }) {
  const { t } = useLang()
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-1 text-xs transition-opacity opacity-40 hover:opacity-100"
      style={{ color: MUTED }}>
      <Copy className="w-3 h-3" />
      {copied ? t('copiado') : t('copiar')}
    </button>
  )
}

function DarkCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border p-4 ${className}`} style={{ background: CARD, borderColor: BORDER }}>
      {children}
    </div>
  )
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>{label}</p>
      {children}
    </div>
  )
}

function DarkTextarea({ value, onChange, rows = 20 }: {
  value: string; onChange?: (v: string) => void; rows?: number
}) {
  return (
    <textarea value={value} onChange={onChange ? e => onChange(e.target.value) : undefined}
      rows={rows} readOnly={!onChange}
      className="w-full outline-none resize-none text-sm font-mono leading-relaxed"
      style={{ background: 'transparent', color: TXT, colorScheme: 'dark' }} />
  )
}

const TABS = [
  { id: 'guion', icon: <FileText className="w-3.5 h-3.5" />, label: 'Guión' },
  { id: 'guia', icon: <List className="w-3.5 h-3.5" />, label: 'Guía' },
  { id: 'personajes', icon: <User className="w-3.5 h-3.5" />, label: 'Personajes' },
  { id: 'locaciones', icon: <MapPin className="w-3.5 h-3.5" />, label: 'Locaciones' },
  { id: 'props', icon: <Package className="w-3.5 h-3.5" />, label: 'Props' },
]

export default function Paso1View({ proyecto, onUpdate, onNext }: Props) {
  const { t } = useLang()
  const [generating, setGenerating] = useState(false)
  const [approvingGuion, setApprovingGuion] = useState(false)
  const [editableGuion, setEditableGuion] = useState(proyecto.paso1?.guion ?? '')
  const [editingGuion, setEditingGuion] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [activeTab, setActiveTab] = useState('guion')
  const [estiloNarradorId, setEstiloNarradorId] = useState<string>(proyecto.estiloNarrador ?? '')
  const [userEstilos, setUserEstilos] = useState<EstiloNarrador[]>([])
  const [showEstiloMenu, setShowEstiloMenu] = useState(false)
  const [estilosVisuales, setEstilosVisuales] = useState<EstiloVisual[]>(getAllEstilos())
  const [personajeAssets, setPersonajeAssets] = useState<{ id: string; nombre: string; alias: string; tipo: string; imagenFile?: string }[]>([])

  const allEstilos: EstiloNarrador[] = [...ESTILOS_BUILTIN, ...userEstilos]
  const selectedEstilo = allEstilos.find(e => e.id === estiloNarradorId)

  useEffect(() => {
    fetch('/api/prompts-narrador').then(r => r.ok ? r.json() : []).then(setUserEstilos).catch(() => {})
    fetch('/api/estilos-visuales').then(r => r.ok ? r.json() : []).then(overrides => setEstilosVisuales(getAllEstilos(overrides))).catch(() => {})
    fetch('/api/assets').then(r => r.ok ? r.json() : []).then((a: { id: string; nombre: string; alias: string; tipo: string; imagenFile?: string }[]) => setPersonajeAssets(a.filter(x => x.tipo === 'personaje'))).catch(() => {})
  }, [])

  const genStarted = useRef(false)
  useEffect(() => {
    if (!proyecto.paso1 && !genStarted.current) { genStarted.current = true; generate() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const paso1 = proyecto.paso1

  async function generate() {
    if (generating) return
    setGenerating(true)
    const res = await fetch('/api/generate/script', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, estiloNarradorId: estiloNarradorId || undefined }),
    })
    const data = await res.json()
    setGenerating(false)
    if (data.guion) {
      onUpdate({ ...proyecto, paso1: data })
      setEditableGuion(data.guion)
      playCompletionSound()
      toast.success('¡Guión generado!')
    } else {
      apiErrorToast(data.error || t('errorGenerar'))
    }
  }

  async function analyzeGuion(guion: string) {
    setAnalyzing(true)
    const res = await fetch('/api/generate/analyze-script', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, guion }),
    })
    const data = await res.json()
    setAnalyzing(false)
    if (data.guion) {
      onUpdate({ ...proyecto, paso1: data })
      setEditableGuion(data.guion)
      playCompletionSound()
      toast.success('Guión analizado — metadatos generados')
    } else {
      apiErrorToast(data.error || t('errorGenerar'))
    }
  }

  async function approveGuion() {
    setApprovingGuion(true)
    const updatedPaso1: Paso1Data = { ...paso1!, guion: editableGuion, guionAprobado: true }
    const res = await fetch(`/api/projects/${proyecto.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paso1: updatedPaso1, status: 'paso2' }),
    })
    const data = await res.json()
    setApprovingGuion(false)
    onUpdate(data)
    toast.success('Guión aprobado')
    onNext()
  }

  // Guion pasted at project creation — needs metadata analysis
  if (paso1 && paso1.guion && !paso1.guia) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>{t('paso1')}</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>Guión cargado · genera los metadatos con IA</p>
        </div>
        <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Tu guión</p>
          <div className="max-h-64 overflow-y-auto">
            <DarkTextarea value={paso1.guion} rows={12} />
          </div>
          <p className="text-xs font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>
            {paso1.guion.trim().split(/\s+/).filter(Boolean).length} palabras
          </p>
        </div>
        <div className="flex justify-center">
          <button onClick={() => analyzeGuion(paso1.guion)} disabled={analyzing}
            className="flex items-center gap-2 px-8 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {analyzing ? 'Analizando...' : 'Generar metadatos con IA'}
          </button>
        </div>
      </div>
    )
  }

  if (!paso1) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>{t('paso1')}</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>
            {generating ? 'Generando guión con IA...' : 'Listo para generar'}
          </p>
        </div>

        {generating ? (
          <div className="flex flex-col items-center gap-8 py-16">
            {/* Animated rings */}
            <div className="relative flex items-center justify-center" style={{ width: 120, height: 120 }}>
              {/* outer ring pulse */}
              <div className="absolute inset-0 rounded-full animate-ping" style={{ background: 'rgba(43,122,255,0.08)', animationDuration: '1.8s' }} />
              {/* mid ring */}
              <div className="absolute rounded-full animate-pulse" style={{ inset: 12, background: 'rgba(43,122,255,0.12)', animationDuration: '1.2s' }} />
              {/* spinning arc */}
              <div className="absolute inset-0 rounded-full animate-spin" style={{
                background: 'conic-gradient(from 0deg, transparent 75%, rgba(43,122,255,0.8) 100%)',
                animationDuration: '1.2s',
              }} />
              <div className="absolute rounded-full" style={{ inset: 3, background: '#06060a' }} />
              {/* icon */}
              <div className="relative z-10 w-12 h-12 rounded-full flex items-center justify-center"
                style={{ background: 'rgba(43,122,255,0.15)', border: '1px solid rgba(43,122,255,0.35)' }}>
                <Sparkles className="w-5 h-5" style={{ color: AC }} />
              </div>
            </div>

            {/* Animated phrases */}
            <div className="text-center space-y-2">
              <p className="font-bold text-base animate-pulse" style={{ color: TXT }}>Escribiendo guión...</p>
              <p className="text-xs" style={{ color: MUTED }}>La IA está dando vida a tu idea</p>
            </div>

            {/* Animated dots bar */}
            <div className="flex gap-1.5">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} className="w-1.5 h-1.5 rounded-full animate-bounce"
                  style={{ background: AC, opacity: 0.7, animationDelay: `${i * 0.15}s`, animationDuration: '0.8s' }} />
              ))}
            </div>
          </div>
        ) : (
          <div className="flex justify-center">
            <button onClick={generate}
              className="flex items-center gap-2 px-8 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              <Sparkles className="w-4 h-4" /> {t('generar')}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-base" style={{ color: TXT }}>{t('paso1')}</h2>
        <div className="flex gap-2">
          <button onClick={generate} disabled={generating}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            {generating ? t('generando') : t('regenerar')}
          </button>
          {paso1.guionAprobado && (
            <button onClick={onNext}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              {t('paso2')} <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tab nav */}
      <div className="flex gap-1 overflow-x-auto border-b pb-0" style={{ borderColor: BORDER }}>
        {TABS.map(tab => {
          const active = activeTab === tab.id
          return (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className="flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium shrink-0 transition-all"
              style={{
                color: active ? TXT : MUTED,
                borderBottom: active ? `2px solid ${AC}` : '2px solid transparent',
                marginBottom: active ? '-1px' : '0',
              }}>
              <span style={{ color: active ? AC : 'rgba(240,244,255,0.25)' }}>{tab.icon}</span>
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* GUIÓN */}
      {activeTab === 'guion' && (
        <div className="space-y-3">
          <DarkCard>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>{t('guion')}</p>
              <div className="flex items-center gap-3">
                <CopyBtn text={editableGuion} />
                <button onClick={() => setEditingGuion(!editingGuion)}
                  className="text-xs transition-opacity opacity-40 hover:opacity-100"
                  style={{ color: MUTED }}>
                  {editingGuion ? t('guardar') : t('editar')}
                </button>
              </div>
            </div>
            {editingGuion ? (
              <DarkTextarea value={editableGuion} onChange={setEditableGuion} rows={20} />
            ) : (
              <pre className="text-sm whitespace-pre-wrap font-mono leading-relaxed max-h-96 overflow-y-auto" style={{ color: TXT }}>
                {editableGuion}
              </pre>
            )}
          </DarkCard>
          <div className="flex justify-end">
            {paso1.guionAprobado ? (
              <div className="flex items-center gap-2 text-sm font-medium" style={{ color: '#22c55e' }}>
                <CheckCircle className="w-4 h-4" /> {t('aprobado')}
              </div>
            ) : (
              <button onClick={approveGuion} disabled={approvingGuion}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: AC, color: '#fff' }}>
                {approvingGuion ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                {approvingGuion ? 'Guardando...' : t('aprobar')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* GUÍA */}
      {activeTab === 'guia' && (
        <DarkCard>
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>{t('guia')}</p>
            <CopyBtn text={paso1.guia} />
          </div>
          <pre className="text-sm whitespace-pre-wrap leading-relaxed" style={{ color: TXT }}>{paso1.guia}</pre>
        </DarkCard>
      )}

      {/* PERSONAJES */}
      {activeTab === 'personajes' && (
        <div className="space-y-3">
          {paso1.personajes.length > 0 && (
            <div className="flex justify-end">
              <a href={`/api/generate/export-personajes?proyectoId=${proyecto.id}`} download
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
                style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
                <Download className="w-3.5 h-3.5" /> Descargar personajes (.txt)
              </a>
            </div>
          )}
          {paso1.personajes.map((p, i) => (
            <PersonajeCard key={i} personaje={p} index={i} proyectoId={proyecto.id}
              estilos={estilosVisuales} defaultEstiloId={proyecto.estiloVisual ?? 'realista'}
              personajeAssets={personajeAssets} onProyectoUpdate={onUpdate}
              onUpdate={async (updates) => {
                const newPersonajes = [...paso1.personajes]
                newPersonajes[i] = { ...newPersonajes[i], ...updates }
                const updatedPaso1 = { ...paso1, personajes: newPersonajes }
                await fetch(`/api/projects/${proyecto.id}`, {
                  method: 'PUT', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ paso1: updatedPaso1 }),
                })
                onUpdate({ ...proyecto, paso1: updatedPaso1 })
              }} />
          ))}
        </div>
      )}

      {/* LOCACIONES */}
      {activeTab === 'locaciones' && (
        <div className="space-y-3">
          {paso1.locaciones.map((l, i) => (
            <LocacionCard key={i} locacion={l}
              onUpdate={async (updates) => {
                const newLocaciones = [...paso1.locaciones]
                newLocaciones[i] = { ...newLocaciones[i], ...updates }
                const updatedPaso1 = { ...paso1, locaciones: newLocaciones }
                await fetch(`/api/projects/${proyecto.id}`, {
                  method: 'PUT', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ paso1: updatedPaso1 }),
                })
                onUpdate({ ...proyecto, paso1: updatedPaso1 })
              }} />
          ))}
        </div>
      )}

      {/* PROPS */}
      {activeTab === 'props' && (
        <div className="space-y-3">
          {paso1.props.map((p, i) => (
            <DarkCard key={i}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Package className="w-3.5 h-3.5" style={{ color: AC }} />
                  <p className="text-sm font-semibold" style={{ color: TXT }}>{p.nombre}</p>
                </div>
                <CopyBtn text={p.prompt} />
              </div>
              <p className="text-sm mb-3" style={{ color: MUTED }}>{p.descripcion}</p>
              <div className="rounded-lg p-3" style={{ background: 'rgba(43,122,255,0.06)', border: `1px solid rgba(43,122,255,0.12)` }}>
                <p className="text-[10px] font-mono uppercase tracking-wider mb-1.5" style={{ color: AC }}>Prompt</p>
                <p className="text-xs font-mono" style={{ color: TXT }}>{p.prompt}</p>
              </div>
            </DarkCard>
          ))}
        </div>
      )}

    </div>
  )
}

function PersonajeCard({ personaje, index, proyectoId, estilos, defaultEstiloId, personajeAssets, onProyectoUpdate, onUpdate }: {
  personaje: Personaje; index: number; proyectoId: string
  estilos: EstiloVisual[]; defaultEstiloId: string
  personajeAssets: { id: string; nombre: string; alias: string; tipo: string; imagenFile?: string }[]
  onProyectoUpdate: (p: Proyecto) => void
  onUpdate: (updates: { imagenFile?: string; prompt?: string }) => void
}) {
  const [generating, setGenerating] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [showReplaceMenu, setShowReplaceMenu] = useState(false)
  const [showLightbox, setShowLightbox] = useState(false)
  const [estiloId, setEstiloId] = useState(defaultEstiloId)
  const [showEstiloMenu, setShowEstiloMenu] = useState(false)
  const [editablePrompt, setEditablePrompt] = useState(personaje.prompt)
  const [savingPrompt, setSavingPrompt] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // `estilos` starts as just the built-ins and loads the account's custom styles async — if
  // defaultEstiloId points at a custom style created after project creation, the very first
  // render (before that fetch resolves) can't find it and getEstilo() silently falls back to
  // ESTILOS_VISUALES[0], showing the wrong style in the picker. Self-heal once the full list
  // (including custom styles) actually arrives — a no-op if the user already picked something
  // else in the meantime, since real selections are always present in the loaded list.
  useEffect(() => {
    if (!estilos.some(e => e.id === estiloId) && estilos.some(e => e.id === defaultEstiloId)) {
      setEstiloId(defaultEstiloId)
    }
  }, [estilos, defaultEstiloId, estiloId])
  const estilo = getEstilo(estiloId, estilos)
  const promptDirty = editablePrompt !== personaje.prompt

  const imgUrl = personaje.imagenFile
    ? `/api/files/personaje?proyectoId=${proyectoId}&filename=${personaje.imagenFile}&t=${Date.now()}`
    : null

  async function reemplazarPersonaje(assetId: string) {
    setReplacing(true)
    setShowReplaceMenu(false)
    const res = await fetch('/api/generate/personaje-reemplazar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId, personajeIndex: index, assetId, actualizarPrompts: true }),
    })
    const data = await res.json()
    setReplacing(false)
    if (data.personaje) {
      const updated = await (await fetch(`/api/projects/${proyectoId}`)).json()
      onProyectoUpdate(updated)
      setEditablePrompt(data.personaje.prompt)
      toast.success(
        data.promptsActualizados > 0
          ? `Reemplazado por "${data.personaje.nombre}" — ${data.promptsActualizados} prompt(s) ya generados actualizados para incluirlo`
          : `Reemplazado por "${data.personaje.nombre}"`
      )
    } else {
      apiErrorToast(data.error || 'Error al reemplazar')
    }
  }

  async function guardarPrompt() {
    setSavingPrompt(true)
    await onUpdate({ prompt: editablePrompt })
    setSavingPrompt(false)
    toast.success('Características guardadas')
  }

  async function subirReferencia(file: File) {
    if (!file.type.startsWith('image/')) return toast.error('El archivo debe ser una imagen')
    setUploading(true)
    const fd = new FormData()
    fd.append('personajeIndex', String(index))
    fd.append('image', file)
    const res = await fetch(`/api/projects/${proyectoId}/personaje-image-upload`, { method: 'POST', body: fd })
    const data = await res.json()
    setUploading(false)
    if (data.filename) {
      onUpdate({ imagenFile: data.filename })
      toast.success('Referencia subida — se usará en vez de una imagen generada por IA')
    } else {
      apiErrorToast(data.error || 'Error al subir')
    }
  }

  async function generateImg() {
    setGenerating(true)
    const res = await fetch('/api/generate/personaje-image', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId, personajeIndex: index, prompt: personaje.prompt, estiloId }),
    })
    const data = await res.json()
    setGenerating(false)
    if (data.filename) {
      onUpdate({ imagenFile: data.filename })
      toast.success('Imagen de referencia generada')
    } else {
      apiErrorToast(data.error || 'Error al generar')
    }
  }

  async function regeneratePersonaje() {
    setRegenerating(true)
    const res = await fetch('/api/generate/personaje-reprompt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId, personajeIndex: index, estiloId }),
    })
    const data = await res.json()
    setRegenerating(false)
    if (data.prompt) {
      onUpdate({ prompt: data.prompt, imagenFile: data.filename })
      // editablePrompt is separate local state (so the textarea can be edited without saving on
      // every keystroke) — it only ever initializes from personaje.prompt on mount, so without
      // this it silently keeps showing the OLD text after a rewrite even though onUpdate above
      // already persisted the new one to the project.
      setEditablePrompt(data.prompt)
      if (data.warning) toast(data.warning)
      else toast.success(`Personaje adaptado a estilo ${estilo.label}`)
    } else {
      apiErrorToast(data.error || 'Error al regenerar')
    }
  }

  return (
    <DarkCard>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <User className="w-3.5 h-3.5" style={{ color: AC }} />
          <p className="text-sm font-semibold" style={{ color: TXT }}>{personaje.nombre}</p>
        </div>
        <CopyBtn text={personaje.prompt} />
      </div>
      <p className="text-sm mb-3" style={{ color: MUTED }}>{personaje.descripcion}</p>
      <div className="flex gap-3 mb-3">
        <div className="shrink-0 flex flex-col gap-1.5">
          {imgUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imgUrl} alt={personaje.nombre} onClick={() => setShowLightbox(true)}
              className="w-20 h-20 rounded-lg object-cover border cursor-pointer hover:opacity-80 transition-opacity" style={{ borderColor: BORDER }}
              title="Clic para ver en grande" />
          )}
          <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
            className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-medium transition-all hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}
            title="Subir tu propia imagen de referencia en vez de generarla con IA">
            {uploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
            {uploading ? 'Subiendo...' : 'Subir ref.'}
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) subirReferencia(f); e.target.value = '' }} />
        </div>
        <div className="flex-1 rounded-lg p-3 space-y-1.5" style={{ background: 'rgba(43,122,255,0.06)', border: `1px solid rgba(43,122,255,0.12)` }}>
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: AC }}>Características (editable)</p>
            {promptDirty && (
              <button onClick={guardarPrompt} disabled={savingPrompt}
                className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: AC, color: '#fff' }}>
                {savingPrompt ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                Guardar
              </button>
            )}
          </div>
          <textarea value={editablePrompt} onChange={e => setEditablePrompt(e.target.value)} rows={4}
            className="w-full outline-none text-xs font-mono resize-y bg-transparent"
            style={{ color: TXT, colorScheme: 'dark' }} />
        </div>
      </div>

      {/* Estilo selector */}
      <div className="relative mb-2">
        <button type="button" onClick={() => setShowEstiloMenu(v => !v)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
          style={{ borderColor: BORDER, color: TXT, background: 'rgba(240,244,255,0.03)' }}>
          <span>{estilo.emoji} Estilo: {estilo.label}</span>
          <ChevronDown className="w-3.5 h-3.5" style={{ color: MUTED, transform: showEstiloMenu ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
        </button>
        {showEstiloMenu && (
          <div className="absolute left-0 right-0 top-full mt-1 rounded-xl border shadow-2xl z-50 py-1 overflow-y-auto grid grid-cols-2 gap-0.5 p-1"
            style={{ background: '#0d0d18', borderColor: BORDER, maxHeight: 260 }}>
            {estilos.map(e => (
              <button key={e.id} type="button" onClick={() => { setEstiloId(e.id); setShowEstiloMenu(false) }}
                className="px-2.5 py-2 text-left flex items-center gap-1.5 text-xs rounded-lg hover:opacity-80 transition-all"
                style={{ color: estiloId === e.id ? AC : TXT, background: estiloId === e.id ? 'rgba(43,122,255,0.1)' : 'transparent' }}>
                <span>{e.emoji}</span><span className="truncate">{e.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 relative">
        {personajeAssets.length > 0 && (
          <div className="relative">
            <button onClick={() => setShowReplaceMenu(v => !v)} disabled={replacing}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
              style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}
              title="Reemplazar este personaje por uno ya existente en Mis Personajes">
              {replacing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              {replacing ? 'Reemplazando...' : 'Reemplazar por existente'}
            </button>
            {showReplaceMenu && (
              <div className="absolute right-0 bottom-full mb-1 rounded-xl border shadow-2xl z-50 py-1 overflow-y-auto w-64"
                style={{ background: '#0d0d18', borderColor: BORDER, maxHeight: 260 }}>
                {personajeAssets.map(a => (
                  <button key={a.id} type="button" onClick={() => reemplazarPersonaje(a.id)}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-xs hover:opacity-80 transition-all"
                    style={{ color: TXT }}>
                    <span style={{ color: AC }}>@{a.nombre}</span>
                    <span style={{ color: MUTED }}>{a.alias}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <button onClick={regeneratePersonaje} disabled={regenerating || generating}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
          style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}>
          {regenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          {regenerating ? 'Adaptando...' : 'Reescribir personaje'}
        </button>
        <button onClick={generateImg} disabled={generating || regenerating}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
          style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
          {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
          {generating ? 'Generando...' : personaje.imagenFile ? 'Regenerar imagen' : 'Generar imagen'}
        </button>
      </div>
      <p className="text-[10px] mt-2" style={{ color: 'rgba(240,244,255,0.2)' }}>
        Fondo blanco, foto de referencia — se adjunta automáticamente al generar los planos donde aparece este personaje.
        Edita el texto de arriba y dale &quot;Guardar&quot; si la IA no lo está generando como querés (ej. especificar género, edad, ropa exacta).
        &quot;Subir ref.&quot; usa tu propia imagen en vez de generar una con IA.
        &quot;Reemplazar por existente&quot; lo cambia por un personaje de Mis Personajes y actualiza los prompts ya generados para que lo referencien.
        &quot;Generar/Regenerar imagen&quot; usa el prompt actual con el estilo elegido arriba, sin tocar el texto.
        &quot;Reescribir personaje&quot; además reescribe el prompt para que quede coherente con ese estilo.
      </p>

      {showLightbox && imgUrl && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-8" style={{ background: 'rgba(0,0,0,0.85)' }}
          onClick={() => setShowLightbox(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgUrl} alt={personaje.nombre} className="max-w-full max-h-full rounded-xl object-contain" />
        </div>
      )}
    </DarkCard>
  )
}

// Same minimal "edit the ficha, save when dirty" pattern as PersonajeCard's prompt editor —
// locaciones have no reference image to manage, so this is just that one piece. Editable for
// every mode (not gated behind modo === 'continuidad'): harmless for Clásico/VEO S/Variable,
// and it's the review screen continuidad relies on for its stricter "ficha de coherencia".
function LocacionCard({ locacion, onUpdate }: { locacion: Locacion; onUpdate: (updates: { prompt?: string }) => void }) {
  const [editablePrompt, setEditablePrompt] = useState(locacion.prompt)
  const [saving, setSaving] = useState(false)
  const dirty = editablePrompt !== locacion.prompt

  async function guardar() {
    setSaving(true)
    await onUpdate({ prompt: editablePrompt })
    setSaving(false)
    toast.success('Características guardadas')
  }

  return (
    <DarkCard>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <MapPin className="w-3.5 h-3.5" style={{ color: AC }} />
          <p className="text-sm font-semibold" style={{ color: TXT }}>{locacion.nombre}</p>
        </div>
        <CopyBtn text={locacion.prompt} />
      </div>
      <p className="text-sm mb-3" style={{ color: MUTED }}>{locacion.descripcion}</p>
      <div className="rounded-lg p-3 space-y-1.5" style={{ background: 'rgba(43,122,255,0.06)', border: `1px solid rgba(43,122,255,0.12)` }}>
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: AC }}>Prompt (editable)</p>
          {dirty && (
            <button onClick={guardar} disabled={saving}
              className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md transition-all hover:opacity-90 disabled:opacity-40"
              style={{ background: AC, color: '#fff' }}>
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Guardar
            </button>
          )}
        </div>
        <textarea value={editablePrompt} onChange={e => setEditablePrompt(e.target.value)} rows={4}
          className="w-full outline-none text-xs font-mono resize-y bg-transparent"
          style={{ color: TXT, colorScheme: 'dark' }} />
      </div>
    </DarkCard>
  )
}
