'use client'
import { useState, useEffect } from 'react'
import { Proyecto } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import { Sparkles, Loader2, ChevronRight, RefreshCw, Copy, Download, Clapperboard, Mic, Film, Send } from 'lucide-react'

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
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-1 text-xs transition-opacity opacity-40 hover:opacity-100 shrink-0" style={{ color: MUTED }}>
      <Copy className="w-3 h-3" />{copied ? 'Copiado' : 'Copiar'}
    </button>
  )
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[10px] font-mono" style={{ color: MUTED }}>
        <span>Generando prompts por escena...</span>
        <span>{done}/{total} escenas · {pct}%</span>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(240,244,255,0.06)' }}>
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: AC }} />
      </div>
    </div>
  )
}

export default function PasoVeoSDramaPromptsView({ proyecto, onUpdate, onNext }: Props) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [regenScene, setRegenScene] = useState<string | null>(null)
  const [veoDisponible, setVeoDisponible] = useState(false)
  const [enviando, setEnviando] = useState(false)
  useEffect(() => {
    fetch('/api/veo-automation/status').then(r => r.json()).then(d => setVeoDisponible(!!d.available)).catch(() => {})
  }, [])
  const drama = proyecto.drama
  const fragmentos = drama?.fragmentos ?? []
  const escenas = Array.from(new Set(fragmentos.map(f => f.escena ?? '')))

  async function generarPrompts() {
    const total = escenas.length
    setProgress({ done: 0, total })
    let sceneIdx = 0
    while (true) {
      const res = await fetch('/api/veos-drama/prompts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id, sceneIdx }),
      })
      const data = await res.json()
      if (!data.fragmentos) { apiErrorToast(data.error || 'Error al generar prompts'); break }
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      setProgress({ done: Math.min(sceneIdx + 1, total), total })
      if (data.done) break
      sceneIdx = data.nextIdx
    }
    setProgress(null)
    playCompletionSound()
    toast.success('Prompts generados')
  }

  async function regenerarEscena(escena: string) {
    const idx = escenas.indexOf(escena)
    if (idx === -1) return
    setRegenScene(escena)
    const res = await fetch('/api/veos-drama/prompts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, sceneIdx: idx }),
    })
    const data = await res.json()
    setRegenScene(null)
    if (data.fragmentos) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success('Escena regenerada')
    } else {
      apiErrorToast(data.error || 'Error al regenerar')
    }
  }

  async function enviarAVeo() {
    // Live check right before sending — the availability ping on mount can go stale if the
    // automation program closed in the meantime.
    const status = await (await fetch('/api/veo-automation/status')).json()
    if (!status.available) return toast.error('El programa de automatización de Veo no está respondiendo — abrilo y volvé a intentar')
    setEnviando(true)
    const res = await fetch('/api/veo-automation/enviar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id }),
    })
    const data = await res.json()
    setEnviando(false)
    if (data.ok) toast.success('Prompts enviados a Veo Studio')
    else apiErrorToast(data.error || 'Error al enviar a Veo')
  }

  if (!fragmentos.length) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Planos requeridos</p>
        <p className="text-sm" style={{ color: MUTED }}>Divide el guion en planos primero.</p>
      </div>
    )
  }

  const anyPromptsYet = fragmentos.some(f => f.videoPrompt)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>Prompts de video (Drama)</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>
            Un prompt completo por plano — listo para pegar en Veo 3.1 (genera video + voz)
          </p>
        </div>
        <div className="flex items-center gap-2">
          {anyPromptsYet && (
            <a href={`/api/veos-drama/export-texto?proyectoId=${proyecto.id}`} download
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
              <Download className="w-3.5 h-3.5" /> Exportar prompts (.txt)
            </a>
          )}
          {anyPromptsYet && veoDisponible && (
            <button onClick={enviarAVeo} disabled={enviando}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
              style={{ background: 'rgba(43,122,255,0.08)', borderColor: 'rgba(43,122,255,0.35)', color: AC }}>
              {enviando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {enviando ? 'Enviando...' : 'Enviar a Veo'}
            </button>
          )}
          {drama?.promptsGenerados && (
            <button onClick={onNext}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              Continuar al Editor <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!anyPromptsYet ? (
        <div className="space-y-3">
          <button onClick={generarPrompts} disabled={!!progress}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            {progress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {progress ? 'Generando...' : `Generar prompts (${escenas.length} escena${escenas.length === 1 ? '' : 's'})`}
          </button>
          {progress && <ProgressBar done={progress.done} total={progress.total} />}
        </div>
      ) : (
        <>
          {progress && <ProgressBar done={progress.done} total={progress.total} />}
          <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
            {escenas.map(escena => {
              const beats = fragmentos.filter(f => (f.escena ?? '') === escena)
              const isRegen = regenScene === escena
              return (
                <div key={escena} className="rounded-2xl border overflow-hidden" style={{ borderColor: BORDER }}>
                  <div className="px-4 py-2.5 flex items-center justify-between" style={{ background: '#0f1117' }}>
                    <span className="flex items-center gap-2 text-xs font-mono font-bold" style={{ color: AC }}>
                      <Clapperboard className="w-3.5 h-3.5" /> {escena || 'Sin escena'}
                    </span>
                    <button onClick={() => regenerarEscena(escena)} disabled={isRegen || !!progress}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
                      style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}>
                      <RefreshCw className={`w-3 h-3 ${isRegen ? 'animate-spin' : ''}`} />
                      {isRegen ? 'Regenerando...' : 'Regenerar escena'}
                    </button>
                  </div>
                  <div className="divide-y" style={{ borderColor: BORDER }}>
                    {beats.map(f => (
                      <div key={f.index} className="p-4 space-y-2" style={{ background: CARD }}>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-mono font-bold" style={{ color: AC }}>
                            {f.tipoBeat === 'dialogo' ? <Mic className="w-3.5 h-3.5" style={{ color: '#22c55e' }} /> : <Film className="w-3.5 h-3.5" style={{ color: MUTED }} />}
                            Plano #{f.index}
                          </span>
                          {f.videoPrompt && <CopyBtn text={f.videoPrompt} />}
                        </div>
                        <p className="text-sm italic" style={{ color: MUTED }}>
                          {f.tipoBeat === 'dialogo' && <strong style={{ color: '#22c55e' }}>{f.personajeHabla}: </strong>}
                          &ldquo;{f.linea}&rdquo;
                        </p>
                        {isRegen ? (
                          <div className="h-3 rounded animate-pulse" style={{ background: 'rgba(240,244,255,0.06)', width: '80%' }} />
                        ) : f.videoPrompt ? (
                          <p className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color: TXT }}>{f.videoPrompt}</p>
                        ) : (
                          <p className="text-xs" style={{ color: 'rgba(240,244,255,0.25)' }}>Sin prompt generado todavía</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
