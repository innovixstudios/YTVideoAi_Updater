'use client'
import { useState, useEffect, useCallback } from 'react'
import { DollarSign, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react'
import type { CostEntry } from '@/lib/costs'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'

const TYPE_LABEL: Record<string, string> = {
  text: '📝 Texto',
  image: '🖼️ Imagen',
  audio: '🎙️ Audio',
  'video-prompts': '🎬 Video',
}
const TYPE_COLOR: Record<string, string> = {
  text: '#60a5fa',
  image: '#a78bfa',
  audio: '#34d399',
  'video-prompts': '#fb923c',
}

interface Props {
  proyectoId: string
  refreshTrigger?: number
}

export default function CostWidget({ proyectoId, refreshTrigger }: Props) {
  const [open, setOpen] = useState(false)
  const [total, setTotal] = useState(0)
  const [entries, setEntries] = useState<CostEntry[]>([])
  const [loading, setLoading] = useState(false)

  const fetchCosts = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/projects/${proyectoId}/costs`)
      const data = await res.json()
      setTotal(data.total ?? 0)
      setEntries(data.entries ?? [])
    } catch {}
    setLoading(false)
  }, [proyectoId])

  useEffect(() => { fetchCosts() }, [fetchCosts, refreshTrigger])

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <div className="rounded-xl shadow-2xl overflow-hidden w-72 border"
        style={{ background: '#0a0a12', borderColor: BORDER }}>

        {/* Header */}
        <div onClick={() => setOpen(o => !o)}
          className="flex items-center justify-between px-3 py-2 cursor-pointer transition-colors"
          style={{ borderBottom: open ? `1px solid ${BORDER}` : 'none' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(240,244,255,0.03)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
          <div className="flex items-center gap-2">
            <DollarSign className="w-3.5 h-3.5" style={{ color: '#34d399' }} />
            <span className="text-xs font-mono" style={{ color: MUTED }}>Gasto total</span>
            <span className="text-xs font-bold font-mono" style={{ color: '#34d399' }}>${total.toFixed(4)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span onClick={e => { e.stopPropagation(); fetchCosts() }}
              className="cursor-pointer transition-opacity opacity-40 hover:opacity-100"
              style={{ color: MUTED }}>
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            </span>
            {open
              ? <ChevronDown className="w-3.5 h-3.5" style={{ color: MUTED }} />
              : <ChevronUp className="w-3.5 h-3.5" style={{ color: MUTED }} />}
          </div>
        </div>

        {/* Detail */}
        {open && (
          <div className="max-h-64 overflow-y-auto divide-y">
            {entries.length === 0 ? (
              <p className="text-xs text-center py-4" style={{ color: 'rgba(240,244,255,0.2)' }}>Sin gastos registrados</p>
            ) : [...entries].reverse().map(e => (
              <div key={e.id} className="px-3 py-2 space-y-0.5" style={{ borderTop: `1px solid ${BORDER}` }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium" style={{ color: TYPE_COLOR[e.type] ?? TXT }}>
                    {TYPE_LABEL[e.type] ?? e.type}
                  </span>
                  <span className="text-xs font-bold font-mono" style={{ color: '#34d399' }}>${e.costUSD.toFixed(4)}</span>
                </div>
                <p className="text-xs truncate" style={{ color: MUTED }}>{e.description}</p>
                <p className="text-[10px] font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>
                  {e.inputTokens ? `${e.inputTokens.toLocaleString()} in · ${e.outputTokens?.toLocaleString()} out` : ''}
                  {e.characters ? `${e.characters.toLocaleString()} chars` : ''}
                  {e.images ? `${e.images} imagen(es)` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
