'use client'
import { useState } from 'react'
import { useLang } from '@/context/LangContext'
import { Proyecto } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import { Sparkles, Video, Loader2 } from 'lucide-react'
import { CopyBtn } from './Paso2View'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

export default function PasoVideoPromptsView({ proyecto, onUpdate }: Props) {
  const { t } = useLang()
  const [generatingVideo, setGeneratingVideo] = useState(false)
  const videoPrompts = proyecto.paso2?.videoPrompts ?? []
  const shotsGenerados = proyecto.paso2?.imagenesVisuales?.length ?? 0

  async function generateVideoPromptsHandler() {
    setGeneratingVideo(true)
    const res = await fetch('/api/generate/video-prompts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id }),
    })
    const data = await res.json()
    setGeneratingVideo(false)
    if (data.videoPrompts) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      playCompletionSound()
      toast.success(`${data.videoPrompts.length} prompts de video generados`)
    } else {
      apiErrorToast(data.error || t('errorGenerar'))
    }
  }

  if (shotsGenerados === 0) {
    return (
      <div className="border border-dashed rounded-2xl py-16 flex flex-col items-center gap-3"
        style={{ borderColor: BORDER, color: 'rgba(240,244,255,0.2)' }}>
        <Video className="w-8 h-8 opacity-30" />
        <p className="text-sm">Genera primero los planos en el paso de Imágenes</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>Prompts de video</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>
            Para Luma, Kling AI, Runway Gen-3 · agrupados en tomas de ~4s (2-6s) según la narración real, no la imagen estática
          </p>
        </div>
        <button onClick={generateVideoPromptsHandler} disabled={generatingVideo}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40"
          style={{
            background: videoPrompts.length > 0 ? 'rgba(240,244,255,0.05)' : AC,
            borderColor: videoPrompts.length > 0 ? BORDER : AC,
            color: videoPrompts.length > 0 ? TXT : '#fff',
          }}>
          {generatingVideo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {generatingVideo ? t('generando') : videoPrompts.length > 0 ? 'Regenerar' : 'Generar prompts'}
        </button>
      </div>

      {videoPrompts.length > 0 && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <CopyBtn text={videoPrompts.map(v => v.prompt).join('\n\n')} label="Copiar todos" />
          </div>
          {videoPrompts.map((vp, idx) => (
            <div key={idx} className="rounded-xl border p-3 space-y-2" style={{ background: CARD, borderColor: BORDER }}>
              <div className="flex items-center justify-between">
                <span className="text-xs px-2 py-0.5 rounded font-mono" style={{ background: 'rgba(240,244,255,0.06)', color: MUTED }}>
                  Toma {idx + 1} · {vp.inicioSeg}s–{vp.finSeg}s ({Math.round((vp.finSeg - vp.inicioSeg) * 10) / 10}s)
                </span>
                <CopyBtn text={vp.prompt} />
              </div>
              <p className="text-xs font-mono leading-relaxed whitespace-pre-wrap" style={{ color: MUTED }}>{vp.prompt}</p>
            </div>
          ))}
        </div>
      )}

      {videoPrompts.length === 0 && !generatingVideo && (
        <div className="border border-dashed rounded-2xl py-12 flex flex-col items-center gap-3"
          style={{ borderColor: BORDER, color: 'rgba(240,244,255,0.2)' }}>
          <Video className="w-8 h-8 opacity-30" />
          <p className="text-sm">Genera los prompts de video desde la narración real</p>
        </div>
      )}
    </div>
  )
}
