'use client'
import { useEffect, useState } from 'react'
import { Proyecto, MiniaturaConcept } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import { Sparkles, Loader2, ChevronDown, Image as ImageIcon, CheckCircle } from 'lucide-react'
import { MINIATURAS_BUILTIN, type EstiloMiniatura } from '@/lib/estilos-miniaturas'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

// Optional step — thumbnails don't gate the editor or export. Each concept generates 2 image
// variants at once, so the user can pick a favorite instead of settling for the first result.
export default function PasoMiniaturasView({ proyecto, onUpdate }: Props) {
  const [generating, setGenerating] = useState(false)
  const [generatingAll, setGeneratingAll] = useState(false)
  const [estiloMiniaturasId, setEstiloMiniaturasId] = useState<string>(proyecto.estiloMiniaturas ?? '')
  const [userEstilosMin, setUserEstilosMin] = useState<EstiloMiniatura[]>([])
  const [showEstiloMinMenu, setShowEstiloMinMenu] = useState(false)

  const paso1 = proyecto.paso1
  const allEstilosMin: EstiloMiniatura[] = [...MINIATURAS_BUILTIN, ...userEstilosMin]
  const selectedEstiloMin = allEstilosMin.find(e => e.id === estiloMiniaturasId)

  useEffect(() => {
    fetch('/api/estilos-miniaturas').then(r => r.ok ? r.json() : []).then(setUserEstilosMin).catch(() => {})
  }, [])

  async function generateConceptos() {
    setGenerating(true)
    const res = await fetch('/api/generate/miniaturas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, estiloMiniaturasId: estiloMiniaturasId || undefined }),
    })
    const data = await res.json()
    setGenerating(false)
    if (Array.isArray(data)) {
      onUpdate({ ...proyecto, paso1: { ...paso1!, conceptosMiniaturas: data } })
      playCompletionSound()
      toast.success('Conceptos de miniaturas generados')
    } else {
      apiErrorToast(data.error || 'Error al generar')
    }
  }

  async function generateAllImages() {
    if (!paso1?.conceptosMiniaturas) return
    setGeneratingAll(true)
    const pending = paso1.conceptosMiniaturas
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => !c.imagenGenerada)
    for (const { c, idx } of pending) {
      const res = await fetch('/api/generate/miniatura-image', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, conceptoIndex: idx, prompt: c.prompt, count: 2 }),
      })
      if (res.ok) {
        const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
        onUpdate(updated)
      }
    }
    setGeneratingAll(false)
    playCompletionSound()
    toast.success('Miniaturas generadas')
  }

  if (!paso1) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Guión requerido</p>
        <p className="text-sm" style={{ color: MUTED }}>Genera el guión primero para tener títulos de miniatura.</p>
      </div>
    )
  }

  const pendingCount = (paso1.conceptosMiniaturas ?? []).filter(c => !c.imagenGenerada).length

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <ImageIcon className="w-4 h-4" style={{ color: AC }} />
            <h2 className="font-bold text-base" style={{ color: TXT }}>Miniaturas</h2>
          </div>
          <p className="text-xs" style={{ color: MUTED }}>Título → prompt → 2 imágenes por título, elegís la que más te guste.</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Estilo miniatura selector */}
          <div className="relative">
            <button type="button" onClick={() => setShowEstiloMinMenu(v => !v)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium hover:opacity-80"
              style={{ background: estiloMiniaturasId ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.04)', borderColor: estiloMiniaturasId ? 'rgba(43,122,255,0.3)' : BORDER, color: estiloMiniaturasId ? AC : MUTED }}>
              <span>{selectedEstiloMin ? `${selectedEstiloMin.emoji} ${selectedEstiloMin.nombre}` : '🖼️ Estilo miniatura'}</span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {showEstiloMinMenu && (
              <div className="absolute right-0 top-full mt-1 w-52 rounded-xl border shadow-xl z-50 py-1 overflow-y-auto" style={{ background: '#0f0f1a', borderColor: BORDER, maxHeight: 220 }}>
                <button type="button" onClick={() => { setEstiloMiniaturasId(''); setShowEstiloMinMenu(false) }}
                  className="w-full px-3 py-2 text-left text-xs hover:opacity-80" style={{ color: MUTED }}>
                  Sin estilo específico
                </button>
                {allEstilosMin.map(e => (
                  <button key={e.id} type="button" onClick={() => { setEstiloMiniaturasId(e.id); setShowEstiloMinMenu(false) }}
                    className="w-full px-3 py-2 text-left text-xs flex items-center gap-2 hover:opacity-80"
                    style={{ color: estiloMiniaturasId === e.id ? AC : TXT, background: estiloMiniaturasId === e.id ? 'rgba(43,122,255,0.08)' : 'transparent' }}>
                    <span>{e.emoji}</span><span className="truncate">{e.nombre}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button onClick={generateConceptos} disabled={generating}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: AC, borderColor: AC, color: '#fff' }}>
            {generating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {generating ? 'Generando...' : paso1.conceptosMiniaturas ? 'Regenerar conceptos' : 'Generar conceptos'}
          </button>
          {!!paso1.conceptosMiniaturas?.length && pendingCount > 0 && (
            <button onClick={generateAllImages} disabled={generatingAll}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
              style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.35)', color: '#7ba7ff' }}>
              {generatingAll ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {generatingAll ? 'Generando...' : `Generar todas (${pendingCount})`}
            </button>
          )}
        </div>
      </div>

      {!paso1.conceptosMiniaturas ? (
        <div className="flex flex-col items-center py-14 gap-3" style={{ color: 'rgba(240,244,255,0.2)' }}>
          <ImageIcon className="w-10 h-10 opacity-30" />
          <p className="text-sm">Genera conceptos de miniaturas para este proyecto</p>
        </div>
      ) : (
        <div className="space-y-6">
          {paso1.conceptosMiniaturas.map((c, i) => (
            <MiniaturCard
              key={i} concepto={c} index={i} proyectoId={proyecto.id}
              tituloMiniatura={paso1.titulosMiniatura?.[i] ?? ''}
              onUpdate={(updated) => {
                const newConceptos = [...paso1.conceptosMiniaturas!]
                newConceptos[i] = updated
                onUpdate({ ...proyecto, paso1: { ...paso1, conceptosMiniaturas: newConceptos } })
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function MiniaturCard({ concepto, index, proyectoId, tituloMiniatura, onUpdate }: {
  concepto: MiniaturaConcept; index: number; proyectoId: string
  tituloMiniatura: string; onUpdate: (updated: MiniaturaConcept) => void
}) {
  const [editablePrompt, setEditablePrompt] = useState(concepto.prompt)
  const [generating, setGenerating] = useState(false)
  const [favorito, setFavorito] = useState(0)
  // Cache-bust only on an actual new generation (not on every render, which Date.now() would
  // do — same filename gets reused across regenerations, so without this the browser could
  // keep showing the stale cached image after a regenerate).
  const [version, setVersion] = useState(0)

  const filenames = concepto.nombreArchivos?.length ? concepto.nombreArchivos : (concepto.nombreArchivo ? [concepto.nombreArchivo] : [])
  const imgUrls = filenames.map(f => `/api/files/miniatura?proyectoId=${proyectoId}&filename=${f}&v=${version}`)

  async function generateImg() {
    setGenerating(true)
    const promptWithText = tituloMiniatura
      ? `${editablePrompt} Include bold readable text overlay on the image that says exactly: "${tituloMiniatura}" -- large impactful font, high contrast, placed for YouTube thumbnail readability.`
      : editablePrompt
    const res = await fetch('/api/generate/miniatura-image', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId, conceptoIndex: index, prompt: promptWithText, count: 2 }),
    })
    const data = await res.json()
    setGenerating(false)
    if (data.filenames) {
      setFavorito(0)
      setVersion(v => v + 1)
      onUpdate({ ...concepto, prompt: editablePrompt, imagenGenerada: true, nombreArchivos: data.filenames, nombreArchivo: data.filenames[0] })
    } else {
      apiErrorToast(data.error || 'Error al generar')
    }
  }

  return (
    <div className="rounded-xl border overflow-hidden" style={{ borderColor: concepto.imagenGenerada ? 'rgba(34,197,94,0.25)' : BORDER }}>
      {/* Header */}
      <div className="px-4 py-3 flex items-center gap-3 border-b" style={{ background: CARD, borderColor: BORDER }}>
        <div className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
          style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>
          {concepto.numero}
        </div>
        <span className="text-sm font-medium flex-1" style={{ color: TXT }}>Miniatura {concepto.numero}</span>
        {tituloMiniatura && (
          <span className="text-xs truncate max-w-48" style={{ color: MUTED }}>&quot;{tituloMiniatura}&quot;</span>
        )}
        {concepto.imagenGenerada && <CheckCircle className="w-4 h-4 shrink-0" style={{ color: '#22c55e' }} />}
      </div>

      <div className="p-4 space-y-3">
        {imgUrls.length > 0 && (
          <div className="grid gap-2" style={{ gridTemplateColumns: imgUrls.length > 1 ? '1fr 1fr' : '1fr' }}>
            {imgUrls.map((url, i) => (
              <button key={i} type="button" onClick={() => setFavorito(i)}
                className="relative rounded-lg overflow-hidden border aspect-video text-left"
                style={{ borderColor: favorito === i && imgUrls.length > 1 ? AC : BORDER, boxShadow: favorito === i && imgUrls.length > 1 ? '0 0 0 2px rgba(43,122,255,0.4)' : 'none' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Miniatura ${concepto.numero} variante ${i + 1}`} className="w-full h-full object-cover" />
                {imgUrls.length > 1 && (
                  <span className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded"
                    style={{ background: favorito === i ? AC : 'rgba(0,0,0,0.6)', color: '#fff' }}>
                    {favorito === i ? '★ favorita' : `opción ${i + 1}`}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="space-y-2">
          <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Prompt (editable)</p>
          <textarea value={editablePrompt} onChange={e => setEditablePrompt(e.target.value)} rows={5}
            className="w-full px-3 py-2.5 rounded-xl border outline-none text-xs font-mono resize-y"
            style={{ background: 'rgba(240,244,255,0.03)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
            onFocus={e => (e.currentTarget.style.borderColor = AC)}
            onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
        </div>
        <div className="flex justify-end">
          <button onClick={generateImg} disabled={generating}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {generating ? 'Generando...' : concepto.imagenGenerada ? 'Regenerar (2)' : 'Generar imagen (2)'}
          </button>
        </div>
      </div>
    </div>
  )
}
