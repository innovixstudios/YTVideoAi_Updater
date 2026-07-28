'use client'
import { useState, useRef, useEffect } from 'react'
import { useLang } from '@/context/LangContext'
import { Proyecto, ImagenVisual } from '@/types'
import { EstiloVisual, getAllEstilos, getEstilo } from '@/lib/estilos'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import {
  Sparkles, Image as ImageIcon, ChevronRight, RefreshCw,
  CheckCircle, Copy, Zap, RotateCcw, Loader2, X
} from 'lucide-react'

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

const DURACIONES_IMAGEN = [4, 5, 6, 7, 8, 10, 12, 15]
const BATCH_SIZE = 20

export function CopyBtn({ text, label }: { text: string; label?: string }) {
  const { t } = useLang()
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-1 text-xs transition-opacity opacity-40 hover:opacity-100" style={{ color: MUTED }}>
      <Copy className="w-3 h-3" />
      {copied ? t('copiado') : (label ?? t('copiar'))}
    </button>
  )
}

export default function Paso2View({ proyecto, onUpdate, onNext }: Props) {
  const { t } = useLang()
  const [duracionImg, setDuracionImg] = useState(proyecto.paso2?.duracionPorImagen ?? 6)
  const [estiloId, setEstiloId] = useState(proyecto.estiloVisual ?? 'realista')
  const [estilos, setEstilos] = useState<EstiloVisual[]>(getAllEstilos())

  useEffect(() => {
    fetch('/api/estilos-visuales').then(r => r.json()).then(overrides => setEstilos(getAllEstilos(overrides))).catch(() => {})
  }, [])

  const hasTranscript = !!(proyecto.paso3?.transcriptAprobado && (proyecto.paso3?.transcriptSegments?.length ?? 0) > 0)
  const [modoGuion, setModoGuion] = useState<'fijo' | 'pausas'>(hasTranscript ? 'pausas' : 'fijo')
  const [pausaPreview, setPausaPreview] = useState<{ shots: number; totalDuration: number } | null>(null)
  const [generatingBatch, setGeneratingBatch] = useState(false)
  const [generatingImageIdx, setGeneratingImageIdx] = useState<number | null>(null)
  const [generatingAll, setGeneratingAll] = useState(false)
  const [confirmRegenerar, setConfirmRegenerar] = useState(false)
  const [autoMode, setAutoMode] = useState(false)
  const [showEstiloPanel, setShowEstiloPanel] = useState(false)
  const autoRef = useRef(false)

  const paso2 = proyecto.paso2
  const imagenes = paso2?.imagenesVisuales ?? []
  const totalShots = paso2?.totalShots ?? Math.ceil(proyecto.duracionSegundos / duracionImg)
  const shotsGenerados = imagenes.length
  const generadas = imagenes.filter(i => i.imagenGenerada).length
  const allShotsReady = shotsGenerados >= totalShots

  async function generateBatch(startIdx: number, dur?: number): Promise<boolean> {
    setGeneratingBatch(true)
    const res = await fetch('/api/generate/visual-script', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, duracionPorImagen: dur ?? duracionImg, startIdx }),
    })
    const data = await res.json()
    setGeneratingBatch(false)
    if (data.newImages) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      return data.done === true
    } else {
      apiErrorToast(data.error || t('errorGenerar'))
      return false
    }
  }

  async function startGeneration(dur?: number) {
    await fetch(`/api/projects/${proyecto.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estiloVisual: estiloId, resetImagenes: true }),
    })
    const done = await generateBatch(0, dur)
    if (!done && autoRef.current) continueAuto(BATCH_SIZE)
  }

  async function continueAuto(nextIdx: number) {
    if (!autoRef.current) return
    const done = await generateBatch(nextIdx)
    if (!done && autoRef.current) continueAuto(nextIdx + BATCH_SIZE)
    else if (done) { setAutoMode(false); autoRef.current = false; playCompletionSound(); toast.success('Todos los planos generados') }
  }

  function toggleAutoMode() {
    if (autoMode) { autoRef.current = false; setAutoMode(false) }
    else {
      autoRef.current = true; setAutoMode(true)
      if (!generatingBatch) continueAuto(shotsGenerados)
    }
  }

  async function fetchPausaPreview() {
    const res = await fetch(`/api/generate/visual-script-pausas?proyectoId=${proyecto.id}`)
    const data = await res.json()
    setPausaPreview({ shots: data.shots, totalDuration: data.totalDuration })
  }

  async function generateByPausas() {
    await fetch(`/api/projects/${proyecto.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estiloVisual: estiloId, resetImagenes: true }),
    })
    setGeneratingBatch(true)
    const res = await fetch('/api/generate/visual-script-pausas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id }),
    })
    const data = await res.json()
    setGeneratingBatch(false)
    if (data.newImages) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      playCompletionSound()
      toast.success(`${data.totalShots} planos generados · ${data.totalDuration?.toFixed(1)}s total`)
    } else {
      apiErrorToast(data.error || t('errorGenerar'))
    }
  }

  async function generateNextBatch() {
    const done = await generateBatch(shotsGenerados)
    if (!done && autoMode) continueAuto(shotsGenerados + BATCH_SIZE)
  }

  async function generateSingleImage(idx: number) {
    setGeneratingImageIdx(idx)
    if (estiloId !== proyecto.estiloVisual) {
      // Re-generate this shot's prompt with the new style before generating the image
      const rr = await fetch('/api/generate/reprompt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, imagenIndex: idx, estiloId }),
      })
      if (!rr.ok) {
        const d = await rr.json()
        toast.error(d.error || 'Error al re-generar prompt')
        setGeneratingImageIdx(null)
        return
      }
    }
    const res = await fetch('/api/generate/image', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, imagenIndex: idx }),
    })
    const data = await res.json()
    setGeneratingImageIdx(null)
    if (data.filename) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success(`${t('imagenGenerada')} ${idx + 1}`)
    } else {
      apiErrorToast(data.error || t('errorGenerar'))
    }
  }

  async function updateImagePrompt(idx: number, newPrompt: string) {
    const updated = { ...proyecto }
    if (updated.paso2?.imagenesVisuales) {
      updated.paso2.imagenesVisuales[idx] = {
        ...updated.paso2.imagenesVisuales[idx],
        prompt: newPrompt,
        imagenGenerada: false,
        nombreArchivo: undefined,
      }
    }
    await fetch(`/api/projects/${proyecto.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated.paso2 ? { paso2: updated.paso2 } : {}),
    })
    onUpdate(updated)
    toast.success('Prompt actualizado')
  }

  async function repromptSingle(idx: number) {
    const rr = await fetch('/api/generate/reprompt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, imagenIndex: idx, estiloId }),
    })
    const d = await rr.json()
    if (!rr.ok) { toast.error(d.error || 'Error'); return }
    const fresh = await (await fetch(`/api/projects/${proyecto.id}`)).json()
    onUpdate(fresh)
    toast.success('Prompt regenerado')
  }

  async function generateAllImages() {
    setGeneratingAll(true)

    if (estiloId !== proyecto.estiloVisual) {
      // Reprompt ALL shots with new style before generating images
      const allIndexes = imagenes.map((_, idx) => idx)
      toast.loading(`Reescribiendo ${allIndexes.length} prompts con estilo "${getEstilo(estiloId).label}"...`, { id: 'reprompt-all' })
      const rr = await fetch('/api/generate/reprompt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, imagenIndexes: allIndexes, estiloId }),
      })
      toast.dismiss('reprompt-all')
      if (!rr.ok) {
        const d = await rr.json()
        toast.error(d.error || 'Error al re-generar prompts')
        setGeneratingAll(false)
        return
      }
      const fresh = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(fresh)
    }

    const pending = imagenes.map((img, idx) => ({ img, idx })).filter(({ img }) => !img.imagenGenerada)
    for (const { idx } of pending) {
      setGeneratingImageIdx(idx)
      const res = await fetch('/api/generate/image', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, imagenIndex: idx }),
      })
      if (res.ok) {
        const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
        onUpdate(updated)
      }
    }
    setGeneratingImageIdx(null)
    setGeneratingAll(false)
    playCompletionSound()
    toast.success('Todas las imágenes generadas')
  }

  const totalImagenesSetup = Math.ceil(proyecto.duracionSegundos / duracionImg)

  if (!paso2) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>{t('paso2')}</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>Convierte el guión en prompts visuales con timestamps</p>
        </div>

        {/* Duración fija */}
        {modoGuion === 'fijo' && (
          <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
            <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
              {t('duracionImagen')}
            </p>
            <div className="flex flex-wrap gap-2">
              {DURACIONES_IMAGEN.map(d => {
                const active = duracionImg === d
                return (
                  <button key={d} onClick={() => setDuracionImg(d)}
                    className="px-3 py-1.5 rounded-xl text-sm font-medium border transition-all"
                    style={{
                      background: active ? 'rgba(43,122,255,0.12)' : 'transparent',
                      borderColor: active ? AC : BORDER,
                      color: active ? AC : MUTED,
                    }}>
                    {d}{t('segundo')}
                  </button>
                )
              })}
            </div>
            <p className="text-xs font-mono" style={{ color: 'rgba(240,244,255,0.25)' }}>
              → {totalImagenesSetup} planos para {proyecto.duracionSegundos}s
            </p>
          </div>
        )}

        {/* Estilo visual */}
        <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
            Estilo visual
          </p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {estilos.map(e => {
              const active = estiloId === e.id
              return (
                <button key={e.id} onClick={() => setEstiloId(e.id)}
                  className="flex flex-col items-center gap-1 p-3 rounded-xl border text-center transition-all"
                  style={{
                    background: active ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)',
                    borderColor: active ? AC : BORDER,
                  }}>
                  <span className="text-2xl">{e.emoji}</span>
                  <span className="text-xs font-medium" style={{ color: active ? AC : MUTED }}>{e.label}</span>
                </button>
              )
            })}
          </div>
          <p className="text-[11px] font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>
            {getEstilo(estiloId).promptSuffix.substring(0, 90)}…
          </p>
        </div>

        {/* Modo de planos */}
        <div className="rounded-2xl border p-5 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>
            Modo de planos
          </p>
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: 'fijo' as const, emoji: '⏱', label: 'Duración fija', desc: `Todos los planos duran lo mismo (${duracionImg}s)` },
              {
                id: 'pausas' as const, emoji: '🎬', label: 'Por pausas del guión',
                desc: hasTranscript
                  ? `${proyecto.paso3!.transcriptSegments!.length} segmentos · sincronizado con la voz real`
                  : 'Requiere completar División primero',
              },
            ]).map(opt => {
              const active = modoGuion === opt.id
              const disabled = opt.id === 'pausas' && !hasTranscript
              return (
                <button key={opt.id} onClick={() => !disabled && setModoGuion(opt.id)}
                  disabled={disabled}
                  className="flex flex-col gap-1 p-3.5 rounded-xl border text-left transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: active ? 'rgba(43,122,255,0.08)' : 'rgba(240,244,255,0.02)',
                    borderColor: active ? AC : BORDER,
                  }}>
                  <span className="text-sm font-semibold" style={{ color: active ? AC : TXT }}>{opt.emoji} {opt.label}</span>
                  <span className="text-xs" style={{ color: MUTED }}>{opt.desc}</span>
                </button>
              )
            })}
          </div>
          {!hasTranscript && (
            <p className="text-xs px-3 py-2 rounded-xl" style={{ background: 'rgba(245,158,11,0.08)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.2)' }}>
              ⚠️ Completa División de planos (paso 3) para desbloquear planos sincronizados.
            </p>
          )}
        </div>

        {modoGuion === 'fijo' ? (
          <button onClick={() => startGeneration(duracionImg)} disabled={generatingBatch}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {generatingBatch ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generatingBatch
              ? `Generando planos 1–${Math.min(BATCH_SIZE, totalImagenesSetup)}...`
              : `Generar primeros ${Math.min(BATCH_SIZE, totalImagenesSetup)} planos`}
          </button>
        ) : (
          <button onClick={generateByPausas} disabled={generatingBatch}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {generatingBatch ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generatingBatch ? 'Generando planos...' : 'Generar planos por pausas'}
          </button>
        )}
      </div>
    )
  }

  const imgProgress = generadas > 0 ? (generadas / shotsGenerados) * 100 : 0
  const shotsProgress = (shotsGenerados / totalShots) * 100

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>{t('paso2')}</h2>
          <p className="text-xs mt-0.5 font-mono" style={{ color: MUTED }}>
            Planos: {shotsGenerados}/{totalShots} · Imágenes: {generadas}/{shotsGenerados} · {paso2.duracionPorImagen}s/plano
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Style badge */}
          <button onClick={() => setShowEstiloPanel(v => !v)}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl border font-medium transition-all hover:opacity-80"
            style={{ borderColor: showEstiloPanel ? AC : 'rgba(240,244,255,0.15)', color: showEstiloPanel ? AC : TXT, background: showEstiloPanel ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.05)' }}>
            {getEstilo(estiloId).emoji} {getEstilo(estiloId).label}
            <ChevronRight className="w-3.5 h-3.5" style={{ transform: showEstiloPanel ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }} />
          </button>
          {/* Divider */}
          <div className="w-px h-5" style={{ background: BORDER }} />
          <button onClick={generateByPausas} disabled={generatingBatch}
            title="Vuelve a generar todo el guion visual (prompts y planos) usando la división de audio actual — reemplaza los planos existentes"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.35)', color: '#7ba7ff' }}>
            <RotateCcw className="w-3.5 h-3.5" /> Regenerar por pausas
          </button>
          <button onClick={() => startGeneration()} disabled={generatingBatch}
            title="Vuelve a generar todo el guion visual con duración fija por plano — reemplaza los planos existentes"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.35)', color: '#7ba7ff' }}>
            <RotateCcw className={`w-3.5 h-3.5 ${generatingBatch ? 'animate-spin' : ''}`} /> Regenerar duración fija
          </button>
          {shotsGenerados > 0 && (
            <>
              <div className="w-px h-5" style={{ background: BORDER }} />
              <button
                onClick={() => setConfirmRegenerar(true)}
                disabled={generatingAll || generatingImageIdx !== null}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: 'rgba(240,244,255,0.05)', borderColor: 'rgba(240,244,255,0.18)', color: TXT }}>
                <RotateCcw className="w-3.5 h-3.5" /> Regenerar todas
              </button>
            </>
          )}
          {generadas === shotsGenerados && shotsGenerados > 0 && (
            <button onClick={onNext}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              Editor de video <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Estilo panel (collapsible) */}
      {showEstiloPanel && (
        <div className="rounded-2xl border p-4 space-y-3" style={{ background: CARD, borderColor: BORDER }}>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {estilos.map(e => {
              const active = estiloId === e.id
              return (
                <button key={e.id} onClick={() => { setEstiloId(e.id); setShowEstiloPanel(false) }}
                  className="flex flex-col items-center gap-1 p-3 rounded-xl border text-center transition-all"
                  style={{ background: active ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: active ? AC : BORDER }}>
                  <span className="text-2xl">{e.emoji}</span>
                  <span className="text-xs font-medium" style={{ color: active ? AC : MUTED }}>{e.label}</span>
                </button>
              )
            })}
          </div>
          <p className="text-xs" style={{ color: MUTED }}>
            Selecciona el estilo y luego regenera los planos con "Fijo" o "Pausas" en el header.
          </p>
        </div>
      )}

      {/* Batch progress */}
      {!allShotsReady && (
        <div className="rounded-xl border p-4 space-y-3" style={{ background: 'rgba(240,244,255,0.02)', borderColor: BORDER }}>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono" style={{ color: MUTED }}>
              <span>Planos del guión visual</span>
              <span>{shotsGenerados} / {totalShots}</span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(240,244,255,0.06)' }}>
              <div className="h-full rounded-full transition-all" style={{ width: `${shotsProgress}%`, background: AC }} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={generateNextBatch} disabled={generatingBatch}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40"
              style={{ background: AC, color: '#fff' }}>
              {generatingBatch ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generatingBatch
                ? `Generando planos ${shotsGenerados + 1}–${Math.min(shotsGenerados + BATCH_SIZE, totalShots)}...`
                : `Generar planos ${shotsGenerados + 1}–${Math.min(shotsGenerados + BATCH_SIZE, totalShots)}`}
            </button>
            <button onClick={toggleAutoMode}
              className="flex items-center gap-2 px-3 py-2 rounded-xl border text-sm transition-all"
              style={{
                background: autoMode ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.03)',
                borderColor: autoMode ? AC : BORDER,
                color: autoMode ? AC : MUTED,
              }}>
              <Zap className="w-3.5 h-3.5" />
              {autoMode ? 'Auto ON — pausar' : 'Auto: continuar solo'}
            </button>
          </div>
        </div>
      )}

      <div className="space-y-4">
          {shotsGenerados > 0 && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono" style={{ color: MUTED }}>
                <span>Imágenes generadas</span>
                <span>{generadas}/{shotsGenerados} ({Math.round(imgProgress)}%)</span>
              </div>
              <div className="h-1 rounded-full overflow-hidden" style={{ background: 'rgba(240,244,255,0.06)' }}>
                <div className="h-full rounded-full transition-all" style={{ width: `${imgProgress}%`, background: '#22c55e' }} />
              </div>
            </div>
          )}
          {/* Confirm regenerar banner */}
          {confirmRegenerar && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl border"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: 'rgba(240,244,255,0.18)' }}>
              <span className="text-sm flex-1" style={{ color: MUTED }}>
                {estiloId !== proyecto.estiloVisual
                  ? <>Reescribir <strong style={{ color: TXT }}>todos los prompts</strong> al estilo <strong style={{ color: AC }}>{getEstilo(estiloId).label}</strong> y regenerar todas las imágenes.</>
                  : <>Regenerar <strong style={{ color: TXT }}>todas las imágenes</strong>. Las existentes se sobreescribirán.</>
                }
              </span>
              <button onClick={() => setConfirmRegenerar(false)}
                className="px-3 py-1.5 rounded-lg text-xs border shrink-0"
                style={{ borderColor: BORDER, color: MUTED }}>
                Cancelar
              </button>
              <button onClick={() => { setConfirmRegenerar(false); generateAllImages() }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold shrink-0"
                style={{ background: AC, color: '#fff' }}>
                <Sparkles className="w-3.5 h-3.5" /> Confirmar
              </button>
            </div>
          )}
          {/* Generar pendientes */}
          {generadas < shotsGenerados && !generatingAll && (
            <button onClick={() => generateAllImages()} disabled={generatingImageIdx !== null}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40 w-fit"
              style={{ background: AC, color: '#fff' }}>
              <Sparkles className="w-4 h-4" />
              Generar {shotsGenerados - generadas} pendiente{shotsGenerados - generadas !== 1 ? 's' : ''}
              {estiloId !== proyecto.estiloVisual && <span className="text-xs opacity-80 ml-1">(nuevo estilo)</span>}
            </button>
          )}
          {generatingAll && (
            <div className="flex items-center gap-2 text-sm w-fit" style={{ color: MUTED }}>
              <Loader2 className="w-4 h-4 animate-spin" style={{ color: AC }} />
              Generando imagen {generatingImageIdx !== null ? generatingImageIdx + 1 : ''}...
            </div>
          )}
          {imagenes.length > 0 && (
            <div className="flex items-center gap-2">
              <CopyBtn
                text={imagenes.map((img, i) => `Plano ${i + 1}:\n${img.prompt}`).join('\n\n')}
                label={`Copiar todos los prompts (${imagenes.length})`} />
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {imagenes.map((img, idx) => (
              <ImagenCard key={idx} imagen={img} idx={idx} proyectoId={proyecto.id}
                isGenerating={generatingImageIdx === idx}
                onGenerate={() => generateSingleImage(idx)}
                onUpdatePrompt={(p) => updateImagePrompt(idx, p)}
                onReprompt={() => repromptSingle(idx)} />
            ))}
          </div>
        </div>
    </div>
  )
}


function ImagenCard({ imagen, idx, proyectoId, isGenerating, onGenerate, onUpdatePrompt, onReprompt }: {
  imagen: ImagenVisual; idx: number; proyectoId: string; isGenerating: boolean
  onGenerate: () => void; onUpdatePrompt: (p: string) => void; onReprompt: () => void
}) {
  const { t } = useLang()
  const [showModal, setShowModal] = useState(false)

  const imgUrl = imagen.imagenGenerada && imagen.nombreArchivo
    ? `/api/files/image?proyectoId=${proyectoId}&filename=${imagen.nombreArchivo}&t=${Date.now()}`
    : null

  return (
    <>
      <div className="rounded-xl border overflow-hidden"
        style={{ borderColor: imagen.imagenGenerada ? 'rgba(34,197,94,0.25)' : BORDER }}>
        {/* Thumbnail — clickable to open modal */}
        <div className="aspect-video relative flex items-center justify-center cursor-pointer group"
          style={{ background: '#0a0a14' }} onClick={() => setShowModal(true)}>
          {imgUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imgUrl} alt={`Imagen ${idx + 1}`} className="w-full h-full object-cover" />
          ) : (
            <div className="flex flex-col items-center gap-2" style={{ color: 'rgba(240,244,255,0.2)' }}>
              <ImageIcon className="w-8 h-8 opacity-30" />
              <span className="text-xs font-mono">{t('imagen')} {idx + 1}</span>
            </div>
          )}
          {isGenerating && (
            <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(6,6,10,0.8)' }}>
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="w-7 h-7 animate-spin" style={{ color: AC }} />
                <span className="text-xs" style={{ color: MUTED }}>{t('generando')}</span>
              </div>
            </div>
          )}
          {imagen.imagenGenerada && !isGenerating && (
            <div className="absolute top-2 right-2">
              <CheckCircle className="w-4 h-4" style={{ color: '#22c55e' }} />
            </div>
          )}
          <div className="absolute bottom-2 left-2">
            <span className="text-[10px] px-1.5 py-0.5 rounded font-mono"
              style={{ background: 'rgba(6,6,10,0.7)', color: MUTED }}>
              {imagen.inicioSeg}s → {imagen.finSeg}s
            </span>
          </div>
          {/* Hover overlay hint */}
          {imgUrl && (
            <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
              style={{ background: 'rgba(0,0,0,0.45)' }}>
              <span className="text-xs font-semibold" style={{ color: '#fff' }}>Ver prompt</span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-2 flex flex-col" style={{ background: CARD, minHeight: 80 }}>
          <p className="text-xs line-clamp-2 leading-snug mb-1.5" style={{ color: TXT }}>
            {imagen.linea || imagen.descripcion}
          </p>
          {imagen.personajesReferenciados && imagen.personajesReferenciados.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1.5">
              {imagen.personajesReferenciados.map((p, i) => (
                <span key={i} className="text-[10px] px-1.5 py-0.5 rounded border"
                  style={{ borderColor: BORDER, color: MUTED }}>{p}</span>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-1 mt-auto pt-1.5">
            <button onClick={() => setShowModal(true)}
              className="text-xs px-2 py-1 rounded-lg border transition-all hover:opacity-80"
              style={{ color: MUTED, borderColor: BORDER, background: 'rgba(240,244,255,0.04)' }}>
              Ver prompt
            </button>
            <button onClick={onGenerate} disabled={isGenerating}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all hover:opacity-90 disabled:opacity-40"
              style={{
                background: imagen.imagenGenerada ? 'rgba(240,244,255,0.06)' : AC,
                border: '1px solid',
                borderColor: imagen.imagenGenerada ? BORDER : AC,
                color: imagen.imagenGenerada ? MUTED : '#fff',
              }}>
              <Sparkles className="w-3 h-3" />
              {imagen.imagenGenerada ? t('regenerar') : t('generarImagen')}
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox modal */}
      {showModal && (
        <PromptModal
          imagen={imagen} idx={idx} imgUrl={imgUrl}
          isGenerating={isGenerating}
          onClose={() => setShowModal(false)}
          onGenerate={() => { onGenerate(); }}
          onUpdatePrompt={onUpdatePrompt}
          onReprompt={onReprompt}
        />
      )}
    </>
  )
}

function PromptModal({ imagen, idx, imgUrl, isGenerating, onClose, onGenerate, onUpdatePrompt, onReprompt }: {
  imagen: ImagenVisual; idx: number; imgUrl: string | null; isGenerating: boolean
  onClose: () => void; onGenerate: () => void
  onUpdatePrompt: (p: string) => void; onReprompt: () => void
}) {
  const { t } = useLang()
  const [editingPrompt, setEditingPrompt] = useState(false)
  const [draftPrompt, setDraftPrompt] = useState(imagen.prompt)
  const [savingPrompt, setSavingPrompt] = useState(false)
  const [reprompting, setReprompting] = useState(false)
  useEffect(() => { setDraftPrompt(imagen.prompt) }, [imagen.prompt])

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.85)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="w-full max-w-5xl rounded-2xl overflow-hidden flex"
        style={{ background: '#0d0d18', border: `1px solid ${BORDER}`, maxHeight: '90vh' }}>

        {/* Left: image */}
        <div className="flex-1 flex items-center justify-center relative"
          style={{ background: '#06060a', minWidth: 0 }}>
          {imgUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imgUrl} alt={`Imagen ${idx + 1}`} className="w-full h-full object-contain" style={{ maxHeight: '90vh' }} />
          ) : (
            <div className="flex flex-col items-center gap-3" style={{ color: 'rgba(240,244,255,0.2)' }}>
              <ImageIcon className="w-16 h-16 opacity-20" />
              <span className="text-sm font-mono">{t('imagen')} {idx + 1}</span>
            </div>
          )}
          {isGenerating && (
            <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(6,6,10,0.8)' }}>
              <Loader2 className="w-10 h-10 animate-spin" style={{ color: AC }} />
            </div>
          )}
          <div className="absolute top-3 left-3">
            <span className="text-xs px-2 py-1 rounded-lg font-mono"
              style={{ background: 'rgba(6,6,10,0.8)', color: MUTED }}>
              Plano {idx + 1} · {imagen.inicioSeg}s → {imagen.finSeg}s
            </span>
          </div>
        </div>

        {/* Right: prompt panel */}
        <div className="flex flex-col overflow-y-auto" style={{ width: 380, minWidth: 380, borderLeft: `1px solid ${BORDER}` }}>
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: BORDER }}>
            <p className="font-bold text-sm" style={{ color: TXT }}>Prompt · Plano {idx + 1}</p>
            <button onClick={onClose} className="p-1 rounded-lg hover:opacity-70" style={{ color: MUTED }}>
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 p-4 space-y-4 overflow-y-auto">
            {/* Scene line */}
            <div className="space-y-1">
              <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Escena</p>
              <p className="text-sm leading-snug" style={{ color: TXT }}>{imagen.linea || imagen.descripcion}</p>
              {imagen.linea && imagen.descripcion && (
                <p className="text-xs italic" style={{ color: MUTED }}>{imagen.descripcion}</p>
              )}
            </div>

            {/* Characters */}
            {imagen.personajesReferenciados && imagen.personajesReferenciados.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Personajes</p>
                <div className="flex flex-wrap gap-1">
                  {imagen.personajesReferenciados.map((p, i) => (
                    <span key={i} className="text-xs px-2 py-0.5 rounded-full border"
                      style={{ borderColor: BORDER, color: MUTED }}>{p}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Prompt */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Prompt imagen</p>
                <CopyBtn text={imagen.prompt} />
              </div>
              {editingPrompt ? (
                <div className="space-y-2">
                  <textarea
                    value={draftPrompt}
                    onChange={e => setDraftPrompt(e.target.value)}
                    rows={8}
                    className="w-full text-xs font-mono leading-relaxed outline-none resize-none rounded-xl p-3"
                    style={{ background: 'rgba(240,244,255,0.04)', border: `1px solid rgba(43,122,255,0.4)`, color: TXT, colorScheme: 'dark' }}
                    autoFocus
                  />
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => setEditingPrompt(false)}
                      className="text-xs px-3 py-1.5 rounded-lg border hover:opacity-70"
                      style={{ color: MUTED, borderColor: BORDER }}>
                      Cancelar
                    </button>
                    <button
                      onClick={async () => { setSavingPrompt(true); await onUpdatePrompt(draftPrompt); setSavingPrompt(false); setEditingPrompt(false) }}
                      disabled={savingPrompt}
                      className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
                      style={{ background: AC, color: '#fff' }}>
                      {savingPrompt ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
                      {savingPrompt ? 'Guardando...' : 'Guardar'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl p-3" style={{ background: 'rgba(240,244,255,0.03)', border: `1px solid ${BORDER}` }}>
                  <p className="text-xs font-mono leading-relaxed" style={{ color: TXT }}>{imagen.prompt}</p>
                </div>
              )}
            </div>
          </div>

          {/* Footer actions */}
          <div className="p-4 border-t space-y-2" style={{ borderColor: BORDER }}>
            <div className="flex gap-2">
              <button onClick={async () => { setReprompting(true); await onReprompt(); setReprompting(false) }}
                disabled={reprompting}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                style={{ borderColor: BORDER, color: TXT, background: 'rgba(240,244,255,0.04)' }}>
                <RefreshCw className={`w-3.5 h-3.5 ${reprompting ? 'animate-spin' : ''}`} style={{ color: AC }} />
                {reprompting ? 'Generando...' : 'Re-prompt IA'}
              </button>
              <button onClick={() => { setEditingPrompt(!editingPrompt); setDraftPrompt(imagen.prompt) }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium transition-all hover:opacity-80"
                style={{ borderColor: BORDER, color: TXT, background: 'rgba(240,244,255,0.04)' }}>
                ✏️ {editingPrompt ? 'Cancelar edición' : 'Editar prompt'}
              </button>
            </div>
            <button onClick={onGenerate} disabled={isGenerating}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-90 disabled:opacity-40"
              style={{ background: AC, color: '#fff' }}>
              <Sparkles className="w-4 h-4" />
              {isGenerating ? t('generando') : imagen.imagenGenerada ? t('regenerar') : t('generarImagen')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
