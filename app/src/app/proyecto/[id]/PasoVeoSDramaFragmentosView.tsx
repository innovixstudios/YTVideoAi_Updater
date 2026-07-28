'use client'
import { useState } from 'react'
import { Proyecto } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { Sparkles, Loader2, ChevronRight, Film, Mic, Clapperboard } from 'lucide-react'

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

export default function PasoVeoSDramaFragmentosView({ proyecto, onUpdate, onNext }: Props) {
  const [generating, setGenerating] = useState(false)
  const drama = proyecto.drama

  async function fragmentar() {
    setGenerating(true)
    const res = await fetch('/api/veos-drama/fragmentar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id }),
    })
    const data = await res.json()
    setGenerating(false)
    if (data.fragmentos) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success(`${data.totalFragmentos} planos de 8s creados`)
    } else {
      apiErrorToast(data.error || 'Error al fragmentar el guion')
    }
  }

  if (!proyecto.paso1?.guionAprobado) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Guión requerido</p>
        <p className="text-sm" style={{ color: MUTED }}>Aprueba el guion (escenas/acción/diálogo) primero para poder dividirlo en planos.</p>
      </div>
    )
  }

  const fragmentos = drama?.fragmentos ?? []
  const escenas = Array.from(new Set(fragmentos.map(f => f.escena ?? '')))

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>Planos (Drama)</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>
            Divide el guion en planos de 8s — uno por acción o línea de diálogo, sin resumir
          </p>
        </div>
        {fragmentos.length > 0 && (
          <button onClick={fragmentar} disabled={generating}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.35)', color: '#7ba7ff' }}
            title="Vuelve a dividir desde el guion actual — reemplaza los planos existentes">
            <Film className="w-3.5 h-3.5" /> Re-dividir
          </button>
        )}
      </div>

      {!fragmentos.length ? (
        <button onClick={fragmentar} disabled={generating}
          className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
          style={{ background: AC, color: '#fff' }}>
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {generating ? 'Dividiendo...' : 'Dividir guion en planos de 8s'}
        </button>
      ) : (
        <>
          <div className="rounded-xl border p-4 flex items-center justify-between" style={{ background: CARD, borderColor: BORDER }}>
            <p className="text-sm" style={{ color: MUTED }}>
              <strong style={{ color: TXT }}>{fragmentos.length}</strong> planos · {escenas.length} escena{escenas.length === 1 ? '' : 's'} · {(fragmentos.length * 8 / 60).toFixed(1)} min
            </p>
            <button onClick={onNext}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              Continuar a Prompts <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded-2xl border overflow-hidden max-h-[60vh] overflow-y-auto" style={{ borderColor: BORDER }}>
            {escenas.map(escena => (
              <div key={escena}>
                <div className="px-4 py-2 flex items-center gap-2 sticky top-0" style={{ background: '#0f1117', borderBottom: `1px solid ${BORDER}` }}>
                  <Clapperboard className="w-3.5 h-3.5" style={{ color: AC }} />
                  <span className="text-xs font-mono font-bold" style={{ color: AC }}>{escena || 'Sin escena'}</span>
                </div>
                <div className="divide-y" style={{ borderColor: BORDER }}>
                  {fragmentos.filter(f => (f.escena ?? '') === escena).map(f => (
                    <div key={f.index} className="flex items-start gap-2 px-4 py-2.5" style={{ borderBottom: `1px solid ${BORDER}` }}>
                      <span className="text-xs font-mono shrink-0 mt-0.5" style={{ color: 'rgba(240,244,255,0.25)' }}>#{f.index}</span>
                      {f.tipoBeat === 'dialogo' ? <Mic className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: '#22c55e' }} /> : <Film className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: MUTED }} />}
                      <p className="text-sm flex-1" style={{ color: TXT }}>
                        {f.tipoBeat === 'dialogo' && <strong style={{ color: '#22c55e' }}>{f.personajeHabla}: </strong>}
                        {f.linea}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
