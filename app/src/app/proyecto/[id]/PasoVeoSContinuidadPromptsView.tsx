'use client'
import { useState, useEffect, useCallback } from 'react'
import { Proyecto, VeoSFragment } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import { Sparkles, Loader2, ChevronRight, ChevronLeft, RefreshCw, Copy, Wand2, ImageIcon, Save, X, Download, Send } from 'lucide-react'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'
const BATCH_SIZE = 8

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
  onNext: () => void
}

function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-1 text-xs transition-opacity opacity-40 hover:opacity-100 shrink-0" style={{ color: MUTED }}>
      <Copy className="w-3 h-3" />{copied ? 'Copiado' : (label ?? 'Copiar')}
    </button>
  )
}

function CopyAllBtn({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-90 shrink-0"
      style={{ background: copied ? '#22c55e' : AC, color: '#fff' }}>
      <Copy className="w-4 h-4" />{copied ? '¡Copiado!' : label}
    </button>
  )
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[10px] font-mono" style={{ color: MUTED }}>
        <span>Generando prompts...</span>
        <span>{done}/{total} · {pct}%</span>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(240,244,255,0.06)' }}>
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: AC }} />
      </div>
    </div>
  )
}

// Full-screen supervision modal: navigate every fragment's generated image with ←/→, view and
// edit its prompt inline, and regenerate the image or the prompt without leaving the modal.
function ReviewModal({ proyecto, fragmentos, index, setIndex, onUpdate, onClose }: {
  proyecto: Proyecto; fragmentos: VeoSFragment[]; index: number
  setIndex: (i: number) => void
  onUpdate: (p: Proyecto) => void
  onClose: () => void
}) {
  const frag = fragmentos[index]
  const [editablePrompt, setEditablePrompt] = useState(frag.imagenPrompt ?? '')
  const [regeneratingImage, setRegeneratingImage] = useState(false)
  const [regeneratingPrompt, setRegeneratingPrompt] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => { setEditablePrompt(frag.imagenPrompt ?? '') }, [frag.index, frag.imagenPrompt])

  const goPrev = useCallback(() => setIndex(Math.max(0, index - 1)), [index, setIndex])
  const goNext = useCallback(() => setIndex(Math.min(fragmentos.length - 1, index + 1)), [index, fragmentos.length, setIndex])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') goPrev()
      else if (e.key === 'ArrowRight') goNext()
      else if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goPrev, goNext, onClose])

  async function refresh() {
    const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
    onUpdate(updated)
  }

  async function regenerarImagen() {
    setRegeneratingImage(true)
    // Resync the video prompt in parallel — it animates whatever the image shows, so a
    // regenerated image (even from the same text prompt) can leave it stale.
    const resyncVideo = frag.videoPrompt
      ? fetch('/api/veos-continuidad/prompts', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proyectoId: proyecto.id, campo: 'video', fragmentIndex: frag.index }),
        }).catch(() => null)
      : Promise.resolve(null)
    const [res] = await Promise.all([
      fetch('/api/veos-continuidad/generar-imagen', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, fragmentIndex: frag.index }),
      }),
      resyncVideo,
    ])
    const data = await res.json()
    setRegeneratingImage(false)
    if (data.filename) await refresh()
    else apiErrorToast(data.error || 'Error al generar imagen')
  }

  async function regenerarPrompt() {
    setRegeneratingPrompt(true)
    const res = await fetch('/api/veos-continuidad/prompts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, campo: 'imagen', fragmentIndex: frag.index }),
    })
    const data = await res.json()
    setRegeneratingPrompt(false)
    if (data.fragmentos) await refresh()
    else apiErrorToast(data.error || 'Error al regenerar el prompt')
  }

  async function guardarPrompt() {
    setSaving(true)
    const res = await fetch('/api/veos-continuidad/actualizar-prompt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, fragmentIndex: frag.index, campo: 'imagen', prompt: editablePrompt }),
    })
    const data = await res.json()
    setSaving(false)
    if (data.fragmentos) { await refresh(); toast.success('Prompt guardado') }
    else apiErrorToast(data.error || 'Error al guardar')
  }

  const imgUrl = frag.imagenGenerada && frag.nombreArchivoImagen
    ? `/api/files/veos-imagen?proyectoId=${proyecto.id}&filename=${frag.nombreArchivoImagen}&v=${encodeURIComponent(proyecto.actualizadoEn)}`
    : null
  const promptDirty = editablePrompt !== (frag.imagenPrompt ?? '')

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6" style={{ background: 'rgba(0,0,0,0.9)' }}>
      <button onClick={onClose} className="absolute top-4 right-4 p-2 rounded-lg transition-all hover:opacity-80" style={{ color: '#fff' }}>
        <X className="w-5 h-5" />
      </button>

      <button onClick={goPrev} disabled={index === 0}
        className="absolute left-4 top-1/2 -translate-y-1/2 p-3 rounded-full transition-all hover:opacity-80 disabled:opacity-20"
        style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}>
        <ChevronLeft className="w-6 h-6" />
      </button>
      <button onClick={goNext} disabled={index === fragmentos.length - 1}
        className="absolute right-4 top-1/2 -translate-y-1/2 p-3 rounded-full transition-all hover:opacity-80 disabled:opacity-20"
        style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}>
        <ChevronRight className="w-6 h-6" />
      </button>

      <div className="w-full max-w-[95vw] h-[92vh] flex flex-col md:flex-row gap-4 rounded-2xl overflow-hidden"
        style={{ background: '#0d0d18' }} onClick={e => e.stopPropagation()}>
        <div className="flex-1 flex items-center justify-center min-h-[300px]" style={{ background: '#000' }}>
          {imgUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imgUrl} alt={`Fragmento ${frag.index}`} className="max-w-full max-h-full object-contain" />
          ) : (
            <p className="text-sm p-8 text-center" style={{ color: MUTED }}>Sin imagen generada todavía</p>
          )}
        </div>
        <div className="w-full md:w-96 shrink-0 p-5 space-y-3 overflow-y-auto">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold" style={{ color: AC }}>Fragmento {frag.index} / {fragmentos.length}</span>
            <span className="text-xs font-mono" style={{ color: MUTED }}>{frag.duracion.toFixed(1)}s</span>
          </div>
          <p className="text-sm italic" style={{ color: MUTED }}>&ldquo;{frag.linea}&rdquo;</p>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-mono uppercase tracking-[0.15em]" style={{ color: 'rgba(240,244,255,0.3)' }}>Prompt de imagen (editable)</p>
              {promptDirty && (
                <button onClick={guardarPrompt} disabled={saving}
                  className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md transition-all hover:opacity-90 disabled:opacity-40"
                  style={{ background: AC, color: '#fff' }}>
                  {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />} Guardar
                </button>
              )}
            </div>
            <textarea value={editablePrompt} onChange={e => setEditablePrompt(e.target.value)} rows={14}
              className="w-full px-2.5 py-2 rounded-lg border outline-none text-xs font-mono resize-y"
              style={{ background: 'rgba(240,244,255,0.03)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }} />
          </div>

          <div className="flex flex-col gap-2">
            <button onClick={regenerarPrompt} disabled={regeneratingPrompt}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
              style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}>
              {regeneratingPrompt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              {regeneratingPrompt ? 'Regenerando prompt...' : 'Regenerar prompt (IA)'}
            </button>
            <button onClick={regenerarImagen} disabled={regeneratingImage}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
              style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
              {regeneratingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              {regeneratingImage ? 'Generando imagen...' : frag.imagenGenerada ? 'Regenerar imagen' : 'Generar imagen'}
            </button>
          </div>
          <p className="text-[10px]" style={{ color: 'rgba(240,244,255,0.2)' }}>← → para navegar · Esc para cerrar</p>
        </div>
      </div>
    </div>
  )
}

export default function PasoVeoSContinuidadPromptsView({ proyecto, onUpdate, onNext }: Props) {
  const [progress, setProgress] = useState<{ campo: 'imagen' | 'video'; done: number; total: number } | null>(null)
  const [pendingIdx, setPendingIdx] = useState<Set<number>>(new Set())
  const [generatingAll, setGeneratingAll] = useState(false)
  const [generatingIdx, setGeneratingIdx] = useState<number | null>(null)
  const [vista, setVista] = useState<'imagen' | 'video'>('imagen')
  const [reviewIndex, setReviewIndex] = useState<number | null>(null)
  const [regenIdx, setRegenIdx] = useState<number | null>(null)
  const [veoDisponible, setVeoDisponible] = useState(false)
  const [enviando, setEnviando] = useState<'imagen' | 'video' | null>(null)
  useEffect(() => {
    fetch('/api/veo-automation/status').then(r => r.json()).then(d => setVeoDisponible(!!d.available)).catch(() => {})
  }, [])
  const veoS = proyecto.continuidad
  const fragmentos = veoS?.fragmentos ?? []
  const hasAudio = fragmentos.length > 0 && fragmentos.every(f => f.audioGenerado)
  const generadas = fragmentos.filter(f => f.imagenGenerada).length
  const anyPromptsYet = fragmentos.some(f => f.imagenPrompt || f.videoPrompt)

  async function enviarAVeo(campo: 'imagen' | 'video') {
    // Live check right before sending — the availability ping on mount can go stale if the
    // automation program closed in the meantime.
    const status = await (await fetch('/api/veo-automation/status')).json()
    if (!status.available) return toast.error('El programa de automatización de Veo no está respondiendo — abrilo y volvé a intentar')
    setEnviando(campo)
    const res = await fetch('/api/veo-automation/enviar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, campo }),
    })
    const data = await res.json()
    setEnviando(null)
    if (data.ok) toast.success(campo === 'imagen' ? 'Prompts de imagen enviados a Veo Studio' : 'Prompts de video enviados a Veo Studio')
    else apiErrorToast(data.error || 'Error al enviar a Veo')
  }

  async function regenerarPrompts(campo: 'imagen' | 'video' | 'ambos') {
    const total = fragmentos.length
    setProgress({ campo: campo === 'ambos' ? 'imagen' : campo, done: 0, total })
    setPendingIdx(new Set(fragmentos.map(f => f.index)))
    let startIdx = 0
    let latestProyecto = proyecto
    while (true) {
      const batchIndices = fragmentos.slice(startIdx, startIdx + BATCH_SIZE).map(f => f.index)
      const res = await fetch('/api/veos-continuidad/prompts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, campo, startIdx }),
      })
      const data = await res.json()
      if (!data.fragmentos) {
        apiErrorToast(data.error || 'Error al generar prompts')
        break
      }
      latestProyecto = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(latestProyecto)
      setPendingIdx(prev => { const next = new Set(prev); batchIndices.forEach(i => next.delete(i)); return next })
      setProgress({ campo: campo === 'ambos' ? 'imagen' : campo, done: Math.min(startIdx + BATCH_SIZE, total), total })
      if (data.done) break
      startIdx = data.nextIdx
    }
    setProgress(null)
    setPendingIdx(new Set())
    playCompletionSound()
    toast.success('Prompts generados')
  }

  async function regenerarPromptIndividual(campo: 'imagen' | 'video', fragmentIndex: number) {
    setRegenIdx(fragmentIndex)
    const res = await fetch('/api/veos-continuidad/prompts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, campo, fragmentIndex }),
    })
    const data = await res.json()
    setRegenIdx(null)
    if (data.fragmentos) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
    } else {
      apiErrorToast(data.error || 'Error al regenerar el prompt')
    }
  }

  // The fragment's video prompt animates whatever its image actually shows — once a video prompt
  // already exists, regenerating the image (even with the same imagenPrompt text) can change
  // what's pictured, so resync the video prompt in parallel instead of letting it go stale.
  function resyncVideoPromptFor(fragmentIndex: number) {
    const frag = fragmentos.find(f => f.index === fragmentIndex)
    if (!frag?.videoPrompt) return Promise.resolve(null)
    return fetch('/api/veos-continuidad/prompts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, campo: 'video', fragmentIndex }),
    }).catch(() => null)
  }

  async function generarImagen(fragmentIndex: number) {
    setGeneratingIdx(fragmentIndex)
    const [res] = await Promise.all([
      fetch('/api/veos-continuidad/generar-imagen', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, fragmentIndex }),
      }),
      resyncVideoPromptFor(fragmentIndex),
    ])
    const data = await res.json()
    setGeneratingIdx(null)
    if (data.filename) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
    } else {
      apiErrorToast(data.error || 'Error al generar imagen')
    }
  }

  async function generarTodasLasImagenes() {
    setGeneratingAll(true)
    for (const f of fragmentos) {
      if (f.imagenGenerada) continue
      setGeneratingIdx(f.index)
      const [res] = await Promise.all([
        fetch('/api/veos-continuidad/generar-imagen', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proyectoId: proyecto.id, fragmentIndex: f.index }),
        }),
        resyncVideoPromptFor(f.index),
      ])
      if (res.ok) {
        const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
        onUpdate(updated)
      }
    }
    setGeneratingIdx(null)
    setGeneratingAll(false)
    playCompletionSound()
    toast.success('Imágenes generadas')
  }

  // Clean copy — just the prompts, no "Fragmento N:" labels
  const allImagenPrompts = fragmentos.map(f => f.imagenPrompt ?? '').filter(Boolean).join('\n\n')
  const allVideoPrompts = fragmentos.map(f => f.videoPrompt ?? '').filter(Boolean).join('\n\n')

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>Prompts imagen + video</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>
            Cada fragmento tiene un prompt de imagen (frame de referencia) y uno de video (para tu generador externo)
          </p>
        </div>
        <div className="flex items-center gap-2">
          {veoS?.promptsGenerados && (
            <button onClick={onNext}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              Continuar al Editor <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!hasAudio && (
        <div className="rounded-xl border px-4 py-2.5 text-xs" style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)', color: '#f59e0b' }}>
          Todavía no generaste el audio — los prompts se generan igual, usando la duración estimada de la fragmentación. Cuando generes el audio, las duraciones se ajustan solas a lo real.
        </div>
      )}

      {!anyPromptsYet ? (
        <div className="space-y-3">
          <button onClick={() => regenerarPrompts('ambos')} disabled={!!progress}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {progress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {progress ? 'Generando...' : `Generar prompts (${fragmentos.length} fragmentos)`}
          </button>
          {progress && <ProgressBar done={progress.done} total={progress.total} />}
        </div>
      ) : (
        <>
          {/* Tabs: prompts de imagen y de video en secciones separadas, no mezclados */}
          <div className="flex gap-1 p-1 rounded-2xl w-fit" style={{ background: 'rgba(240,244,255,0.03)', border: `1px solid ${BORDER}` }}>
            {([
              { id: 'imagen' as const, label: 'Prompts de imagen' },
              { id: 'video' as const, label: 'Prompts de video' },
            ]).map(opt => (
              <button key={opt.id} type="button" onClick={() => setVista(opt.id)}
                className="px-4 py-2 text-sm font-medium rounded-xl transition-all"
                style={{ background: vista === opt.id ? 'rgba(43,122,255,0.15)' : 'transparent', color: vista === opt.id ? AC : MUTED }}>
                {opt.label}
              </button>
            ))}
          </div>

          {progress && <ProgressBar done={progress.done} total={progress.total} />}

          {/* Toolbar for the active tab */}
          <div className="flex flex-wrap items-center gap-2">
            {vista === 'imagen' ? (
              <>
                <CopyAllBtn text={allImagenPrompts} label={`Copiar todos los prompts de imagen (${fragmentos.length})`} />
                <button onClick={() => regenerarPrompts('imagen')} disabled={!!progress}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
                  style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.35)', color: '#7ba7ff' }}>
                  <RefreshCw className={`w-3.5 h-3.5 ${progress?.campo === 'imagen' ? 'animate-spin' : ''}`} /> Regenerar todos (imagen)
                </button>
                {anyPromptsYet && (
                  <a href={`/api/generate/export-prompts?proyectoId=${proyecto.id}&campo=imagen`} download
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
                    style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
                    <Download className="w-3.5 h-3.5" /> Exportar prompts imágenes
                  </a>
                )}
                {anyPromptsYet && veoDisponible && (
                  <button onClick={() => enviarAVeo('imagen')} disabled={!!enviando}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
                    style={{ background: 'rgba(43,122,255,0.08)', borderColor: 'rgba(43,122,255,0.35)', color: AC }}>
                    {enviando === 'imagen' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {enviando === 'imagen' ? 'Enviando...' : 'Enviar a Veo (imágenes)'}
                  </button>
                )}
                {generadas > 0 && (
                  <a href={`/api/veos-continuidad/exportar-imagenes?proyectoId=${proyecto.id}`} download
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80"
                    style={{ background: 'rgba(34,197,94,0.08)', borderColor: 'rgba(34,197,94,0.3)', color: '#22c55e' }}
                    title="Descarga todas las imágenes generadas en un ZIP, numeradas por fragmento (1.png, 2.png...)">
                    <Download className="w-3.5 h-3.5" /> Exportar ZIP ({generadas})
                  </a>
                )}
                <div className="flex-1" />
                <span className="text-xs font-mono" style={{ color: MUTED }}>{generadas}/{fragmentos.length} imágenes generadas</span>
                <button onClick={generarTodasLasImagenes} disabled={generatingAll || generadas === fragmentos.length}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40"
                  style={{ background: AC, color: '#fff' }}>
                  {generatingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {generatingAll ? `Generando ${generatingIdx ?? ''}...` : `Generar ${fragmentos.length - generadas} pendiente(s)`}
                </button>
              </>
            ) : (
              <>
                <CopyAllBtn text={allVideoPrompts} label={`Copiar todos los prompts de video (${fragmentos.length})`} />
                <button onClick={() => regenerarPrompts('video')} disabled={!!progress}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
                  style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.35)', color: '#7ba7ff' }}>
                  <RefreshCw className={`w-3.5 h-3.5 ${progress?.campo === 'video' ? 'animate-spin' : ''}`} /> Regenerar todos (video)
                </button>
                {anyPromptsYet && (
                  <a href={`/api/generate/export-prompts?proyectoId=${proyecto.id}&campo=video`} download
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
                    style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
                    <Download className="w-3.5 h-3.5" /> Exportar prompts video
                  </a>
                )}
                {anyPromptsYet && veoDisponible && (
                  <button onClick={() => enviarAVeo('video')} disabled={!!enviando}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
                    style={{ background: 'rgba(43,122,255,0.08)', borderColor: 'rgba(43,122,255,0.35)', color: AC }}>
                    {enviando === 'video' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {enviando === 'video' ? 'Enviando...' : 'Enviar a Veo (video)'}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            {vista === 'imagen' ? fragmentos.map((f, i) => {
              const imgUrl = f.imagenGenerada && f.nombreArchivoImagen
                ? `/api/files/veos-imagen?proyectoId=${proyecto.id}&filename=${f.nombreArchivoImagen}&v=${encodeURIComponent(proyecto.actualizadoEn)}`
                : null
              const isGen = generatingIdx === f.index
              const isPending = pendingIdx.has(f.index)
              return (
                <div key={f.index} className="rounded-xl border p-4 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold" style={{ color: AC }}>Fragmento {f.index}</span>
                    <span className="text-xs font-mono" style={{ color: MUTED }}>{f.duracion.toFixed(1)}s</span>
                  </div>
                  <p className="text-sm italic" style={{ color: MUTED }}>&ldquo;{f.linea}&rdquo;</p>

                  <div className="flex gap-3">
                    {imgUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imgUrl} alt={`Fragmento ${f.index}`} onClick={() => setReviewIndex(i)}
                        className="w-24 h-24 rounded-lg object-cover border shrink-0 cursor-pointer hover:opacity-80 transition-opacity" style={{ borderColor: BORDER }}
                        title="Clic para supervisar (navegar, editar prompt, regenerar)" />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-mono uppercase tracking-[0.15em]" style={{ color: 'rgba(240,244,255,0.3)' }}>Imagen</p>
                        {f.imagenPrompt && !isPending && <CopyBtn text={f.imagenPrompt} />}
                      </div>
                      {isPending || regenIdx === f.index ? (
                        <div className="h-3 rounded animate-pulse" style={{ background: 'rgba(240,244,255,0.06)', width: '80%' }} />
                      ) : (
                        <p className="text-xs leading-relaxed" style={{ color: TXT }}>{f.imagenPrompt}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button onClick={() => regenerarPromptIndividual('imagen', f.index)} disabled={regenIdx === f.index || !!progress}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                      style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}
                      title="Regenerar solo el prompt de este fragmento, para ir probando">
                      <RefreshCw className={`w-3.5 h-3.5 ${regenIdx === f.index ? 'animate-spin' : ''}`} />
                      {regenIdx === f.index ? 'Regenerando...' : 'Regenerar prompt'}
                    </button>
                    <button onClick={() => generarImagen(f.index)} disabled={isGen || generatingAll || isPending}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                      style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                      {isGen ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : f.imagenGenerada ? <Wand2 className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      {isGen ? 'Generando...' : f.imagenGenerada ? 'Regenerar imagen' : 'Generar imagen'}
                    </button>
                  </div>
                </div>
              )
            }) : fragmentos.map(f => {
              const isPending = pendingIdx.has(f.index)
              return (
                <div key={f.index} className="rounded-xl border p-4 space-y-2" style={{ background: CARD, borderColor: BORDER }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold" style={{ color: AC }}>Fragmento {f.index}</span>
                    <span className="text-xs font-mono" style={{ color: MUTED }}>{f.duracion.toFixed(1)}s</span>
                  </div>
                  <p className="text-sm italic" style={{ color: MUTED }}>&ldquo;{f.linea}&rdquo;</p>
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-mono uppercase tracking-[0.15em]" style={{ color: 'rgba(240,244,255,0.3)' }}>Video</p>
                    {f.videoPrompt && !isPending && <CopyBtn text={f.videoPrompt} />}
                  </div>
                  {isPending || regenIdx === f.index ? (
                    <div className="h-3 rounded animate-pulse" style={{ background: 'rgba(240,244,255,0.06)', width: '80%' }} />
                  ) : (
                    <p className="text-xs leading-relaxed" style={{ color: TXT }}>{f.videoPrompt}</p>
                  )}
                  <div className="flex justify-end">
                    <button onClick={() => regenerarPromptIndividual('video', f.index)} disabled={regenIdx === f.index || !!progress}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                      style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}
                      title="Regenerar solo el prompt de este fragmento, para ir probando">
                      <RefreshCw className={`w-3.5 h-3.5 ${regenIdx === f.index ? 'animate-spin' : ''}`} />
                      {regenIdx === f.index ? 'Regenerando...' : 'Regenerar prompt'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {reviewIndex !== null && (
        <ReviewModal
          proyecto={proyecto}
          fragmentos={fragmentos}
          index={reviewIndex}
          setIndex={setReviewIndex}
          onUpdate={onUpdate}
          onClose={() => setReviewIndex(null)}
        />
      )}
    </div>
  )
}
