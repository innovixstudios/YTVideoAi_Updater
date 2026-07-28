'use client'
import { useState } from 'react'
import { Proyecto } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { Copy, RefreshCw, History, RotateCcw, Tag } from 'lucide-react'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
}

function CopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all hover:opacity-80"
      style={{ background: 'rgba(240,244,255,0.05)', borderColor: BORDER, color: TXT }}>
      <Copy className="w-3.5 h-3.5" />
      {copied ? 'Copiado' : 'Copiar'}
    </button>
  )
}

function RegenBtn({ label, loading, disabled, onClick }: { label: string; loading: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all hover:opacity-85 disabled:opacity-40"
      style={{ background: 'rgba(43,122,255,0.12)', borderColor: 'rgba(43,122,255,0.4)', color: AC }}>
      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
      {loading ? 'Generando...' : label}
    </button>
  )
}

function DarkCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border p-4" style={{ background: CARD, borderColor: BORDER }}>
      {children}
    </div>
  )
}

function HistorialBtn({ campo, count, open, onToggle }: { campo: string; count: number; open: boolean; onToggle: (campo: string) => void }) {
  if (count === 0) return null
  return (
    <button onClick={() => onToggle(campo)}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all hover:opacity-80"
      style={{
        background: open ? 'rgba(240,244,255,0.08)' : 'rgba(240,244,255,0.05)',
        borderColor: open ? 'rgba(240,244,255,0.2)' : BORDER,
        color: TXT,
      }}>
      <History className="w-3.5 h-3.5" />
      {count} anterior{count > 1 ? 'es' : ''}
    </button>
  )
}

function HistorialTitulos({ campo, versiones, open, onRestore }: {
  campo: string; versiones: string[][]; open: boolean; onRestore: (campo: string, valor: string[]) => void
}) {
  if (!open) return null
  return (
    <div className="mt-3 space-y-2 border-t pt-3" style={{ borderColor: BORDER }}>
      <p className="text-[10px] font-mono uppercase tracking-wider mb-2" style={{ color: 'rgba(240,244,255,0.2)' }}>Versiones anteriores</p>
      {[...versiones].reverse().map((v, idx) => (
        <div key={idx} className="rounded-lg p-2.5 space-y-1.5 border" style={{ background: 'rgba(240,244,255,0.02)', borderColor: BORDER }}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>v{versiones.length - idx}</span>
            <button onClick={() => onRestore(campo, v)}
              className="flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-semibold transition-all hover:opacity-80"
              style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.3)', color: AC }}>
              <RotateCcw className="w-2.5 h-2.5" /> Restaurar
            </button>
          </div>
          {v.map((title, i) => (
            <p key={i} className="text-xs" style={{ color: 'rgba(240,244,255,0.45)' }}>
              <span className="font-mono mr-1.5" style={{ color: 'rgba(240,244,255,0.2)' }}>{i + 1}.</span>{title}
            </p>
          ))}
        </div>
      ))}
    </div>
  )
}

function HistorialTexto({ campo, versiones, open, onRestore }: {
  campo: string; versiones: string[]; open: boolean; onRestore: (campo: string, valor: string) => void
}) {
  if (!open) return null
  return (
    <div className="mt-3 space-y-2 border-t pt-3" style={{ borderColor: BORDER }}>
      <p className="text-[10px] font-mono uppercase tracking-wider mb-2" style={{ color: 'rgba(240,244,255,0.2)' }}>Versiones anteriores</p>
      {[...versiones].reverse().map((v, idx) => (
        <div key={idx} className="rounded-lg p-2.5 border" style={{ background: 'rgba(240,244,255,0.02)', borderColor: BORDER }}>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>v{versiones.length - idx}</span>
            <button onClick={() => onRestore(campo, v)}
              className="flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-semibold transition-all hover:opacity-80"
              style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.3)', color: AC }}>
              <RotateCcw className="w-2.5 h-2.5" /> Restaurar
            </button>
          </div>
          <p className="text-xs leading-relaxed line-clamp-3" style={{ color: 'rgba(240,244,255,0.35)' }}>{v}</p>
        </div>
      ))}
    </div>
  )
}

// Optional step — titles/description/tags are entirely independent from the editor/export
// flow, so nothing here gates progression to any other step.
export default function PasoSEOView({ proyecto, onUpdate }: Props) {
  const [regenSEO, setRegenSEO] = useState<string | null>(null)
  const [seoHistOpen, setSeoHistOpen] = useState<string | null>(null)
  const paso1 = proyecto.paso1

  function toggleHist(campo: string) {
    setSeoHistOpen(prev => prev === campo ? null : campo)
  }

  async function regenerarSEO(campo: 'titulosSEO' | 'titulosMiniatura' | 'descripcion' | 'etiquetas') {
    setRegenSEO(campo)
    const res = await fetch('/api/generate/seo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, campo }),
    })
    const data = await res.json()
    setRegenSEO(null)
    if (res.ok) {
      onUpdate({ ...proyecto, paso1: { ...paso1!, ...data } })
      toast.success('Regenerado')
    } else {
      apiErrorToast(data.error || 'Error al regenerar')
    }
  }

  async function restaurarSEO(campo: string, valor: string | string[]) {
    const updated = { ...paso1!, [campo]: valor }
    const res = await fetch(`/api/projects/${proyecto.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paso1: updated }),
    })
    if (res.ok) {
      onUpdate({ ...proyecto, paso1: updated })
      setSeoHistOpen(null)
      toast.success('Restaurado')
    }
  }

  if (!paso1) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Guión requerido</p>
        <p className="text-sm" style={{ color: MUTED }}>Genera el guión primero — el SEO se deriva de ahí.</p>
      </div>
    )
  }

  const hist = paso1.seoHistorial ?? {}

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Tag className="w-4 h-4" style={{ color: AC }} />
        <h2 className="font-bold text-base" style={{ color: TXT }}>SEO</h2>
      </div>
      <p className="text-xs" style={{ color: MUTED }}>
        Títulos, descripción y etiquetas — revisa y regenera lo que no te guste. No bloquea el resto del proyecto.
      </p>

      {/* Títulos SEO */}
      <DarkCard>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Títulos SEO</p>
          <div className="flex items-center gap-3">
            <HistorialBtn campo="titulosSEO" count={hist.titulosSEO?.length ?? 0} open={seoHistOpen === 'titulosSEO'} onToggle={toggleHist} />
            <RegenBtn label="Regenerar" loading={regenSEO === 'titulosSEO'} disabled={!!regenSEO} onClick={() => regenerarSEO('titulosSEO')} />
            <CopyBtn text={(paso1.titulosSEO ?? []).join('\n')} />
          </div>
        </div>
        <div className="space-y-2">
          {(paso1.titulosSEO ?? []).map((title, i) => (
            <div key={i} className="flex items-start gap-2.5 p-2.5 rounded-lg" style={{ background: 'rgba(240,244,255,0.03)' }}>
              <span className="text-xs font-mono mt-0.5 shrink-0 w-5" style={{ color: 'rgba(240,244,255,0.2)' }}>{i + 1}</span>
              <p className="text-sm" style={{ color: TXT }}>{title}</p>
            </div>
          ))}
        </div>
        <HistorialTitulos campo="titulosSEO" versiones={hist.titulosSEO ?? []} open={seoHistOpen === 'titulosSEO'} onRestore={restaurarSEO} />
      </DarkCard>

      {/* Títulos miniatura */}
      <DarkCard>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Títulos de miniatura</p>
          <div className="flex items-center gap-3">
            <HistorialBtn campo="titulosMiniatura" count={hist.titulosMiniatura?.length ?? 0} open={seoHistOpen === 'titulosMiniatura'} onToggle={toggleHist} />
            <RegenBtn label="Regenerar" loading={regenSEO === 'titulosMiniatura'} disabled={!!regenSEO} onClick={() => regenerarSEO('titulosMiniatura')} />
            <CopyBtn text={(paso1.titulosMiniatura ?? []).join('\n')} />
          </div>
        </div>
        <div className="space-y-2">
          {(paso1.titulosMiniatura ?? []).map((title, i) => (
            <div key={i} className="flex items-start gap-2.5 p-2.5 rounded-lg" style={{ background: 'rgba(240,244,255,0.03)' }}>
              <span className="text-xs font-mono mt-0.5 shrink-0 w-5" style={{ color: 'rgba(240,244,255,0.2)' }}>{i + 1}</span>
              <p className="text-sm font-medium" style={{ color: TXT }}>{title}</p>
            </div>
          ))}
        </div>
        <p className="text-[10px] mt-2" style={{ color: 'rgba(240,244,255,0.2)' }}>
          Usa estos títulos en el paso Miniaturas para generar los prompts e imágenes.
        </p>
        <HistorialTitulos campo="titulosMiniatura" versiones={hist.titulosMiniatura ?? []} open={seoHistOpen === 'titulosMiniatura'} onRestore={restaurarSEO} />
      </DarkCard>

      {/* Descripción */}
      <DarkCard>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Descripción</p>
          <div className="flex items-center gap-3">
            <HistorialBtn campo="descripcion" count={hist.descripcion?.length ?? 0} open={seoHistOpen === 'descripcion'} onToggle={toggleHist} />
            <RegenBtn label="Regenerar" loading={regenSEO === 'descripcion'} disabled={!!regenSEO} onClick={() => regenerarSEO('descripcion')} />
            <CopyBtn text={paso1.descripcion} />
          </div>
        </div>
        <pre className="text-sm whitespace-pre-wrap leading-relaxed" style={{ color: TXT }}>{paso1.descripcion}</pre>
        <HistorialTexto campo="descripcion" versiones={hist.descripcion ?? []} open={seoHistOpen === 'descripcion'} onRestore={restaurarSEO} />
      </DarkCard>

      {/* Etiquetas */}
      <DarkCard>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-mono uppercase tracking-wider" style={{ color: 'rgba(240,244,255,0.25)' }}>Etiquetas</p>
          <div className="flex items-center gap-3">
            <HistorialBtn campo="etiquetas" count={hist.etiquetas?.length ?? 0} open={seoHistOpen === 'etiquetas'} onToggle={toggleHist} />
            <RegenBtn label="Regenerar" loading={regenSEO === 'etiquetas'} disabled={!!regenSEO} onClick={() => regenerarSEO('etiquetas')} />
            <CopyBtn text={paso1.etiquetas ?? ''} />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(paso1.etiquetas ?? '').split(',').filter(Boolean).map((tag, i) => (
            <span key={i} className="text-xs px-2.5 py-1 rounded-full border"
              style={{ borderColor: BORDER, color: MUTED }}>
              {tag.trim()}
            </span>
          ))}
        </div>
        <HistorialTexto campo="etiquetas" versiones={hist.etiquetas ?? []} open={seoHistOpen === 'etiquetas'} onRestore={restaurarSEO} />
      </DarkCard>
    </div>
  )
}
