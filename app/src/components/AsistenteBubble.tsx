'use client'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Sparkles, X, Send, Loader2, Minus, RotateCcw } from 'lucide-react'
import { useAsistenteViewSnapshot } from '@/lib/asistente-context'

const AC = '#2b7aff'
const BG = '#0a0a12'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.45)'
const BORDER = 'rgba(240,244,255,0.09)'

type Msg = { role: 'user' | 'assistant'; content: string }

function currentProyectoId(pathname: string): string | undefined {
  const m = pathname.match(/^\/proyecto\/([^/]+)/)
  return m ? m[1] : undefined
}

// Human label for every static route — used as a fallback when the page itself hasn't
// published a more specific view via useAsistenteView (e.g. project step pages do).
const PAGE_LABELS: [RegExp, string][] = [
  [/^\/dashboard$/, 'Dashboard — Mis proyectos'],
  [/^\/proyecto\/nuevo/, 'Creando un nuevo proyecto'],
  [/^\/editor$/, 'Editor'],
  [/^\/mis-prompts/, 'Mis prompts (estilos de narrador)'],
  [/^\/mis-estilos/, 'Mis estilos (estilos visuales de imagen)'],
  [/^\/mis-miniaturas/, 'Mis miniaturas (estilos de miniatura)'],
  [/^\/mis-personajes/, 'Mis personajes'],
  [/^\/configuracion\/exportacion/, 'Configuración — Carpeta de exportación'],
  [/^\/configuracion/, 'Configuración'],
  [/^\/perfil/, 'Mi perfil'],
]

function fallbackPageLabel(pathname: string): string {
  return PAGE_LABELS.find(([re]) => re.test(pathname))?.[1] ?? pathname
}

export default function AsistenteBubble() {
  const pathname = usePathname()
  const view = useAsistenteViewSnapshot()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const proyectoId = currentProyectoId(pathname)
  const pagina = view.label
    ? `${view.label}${view.detail ? ` — ${view.detail}` : ''}`
    : fallbackPageLabel(pathname)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, open])

  async function handleSend() {
    const text = input.trim()
    if (!text || loading) return
    const next = [...messages, { role: 'user' as const, content: text }]
    setMessages(next)
    setInput('')
    setLoading(true)
    try {
      const res = await fetch('/api/asistente/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next, proyectoId, pagina }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error')
      setMessages(m => [...m, { role: 'assistant', content: data.reply }])
    } catch (e) {
      setMessages(m => [...m, { role: 'assistant', content: `⚠️ ${e instanceof Error ? e.message : 'Error al responder'}` }])
    } finally {
      setLoading(false)
    }
  }

  function handleNewChat() {
    if (messages.length && !confirm('¿Borrar la conversación actual?')) return
    setMessages([])
  }

  return (
    <div style={{ position: 'fixed', bottom: 20, right: 20, zIndex: 60 }}>
      {open && (
        <div
          className="mb-3 flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
          style={{ width: 360, height: 480, background: BG, borderColor: BORDER }}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: BORDER }}>
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 shrink-0" style={{ color: AC }} />
              <div className="min-w-0">
                <p className="text-sm font-semibold" style={{ color: TXT }}>Asistente</p>
                <p className="text-[10px] truncate" style={{ color: MUTED }}>{pagina}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button onClick={handleNewChat} title="Nueva conversación" className="p-1 rounded-lg hover:bg-white/5">
                <RotateCcw className="w-3.5 h-3.5" style={{ color: MUTED }} />
              </button>
              <button onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-white/5">
                <Minus className="w-4 h-4" style={{ color: MUTED }} />
              </button>
            </div>
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.length === 0 && (
              <p className="text-xs leading-relaxed" style={{ color: MUTED }}>
                Veo que estás en <b style={{ color: TXT }}>{pagina}</b>. Pregúntame cómo usar Framely Studio, o pídeme sugerencias de títulos, descripción o SEO para el proyecto abierto.
              </p>
            )}
            {messages.map((m, i) => (
              <div key={i} className="flex" style={{ justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
                <div
                  className="max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap"
                  style={{
                    background: m.role === 'user' ? AC : 'rgba(240,244,255,0.05)',
                    color: m.role === 'user' ? '#fff' : TXT,
                  }}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {loading && <Loader2 className="w-4 h-4 animate-spin" style={{ color: MUTED }} />}
          </div>

          <div className="flex items-center gap-2 p-3 border-t" style={{ borderColor: BORDER }}>
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
              placeholder="Escribe tu pregunta…"
              className="flex-1 h-9 px-3 rounded-lg border outline-none text-xs"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT }}
            />
            <button
              onClick={handleSend}
              disabled={loading || !input.trim()}
              className="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center disabled:opacity-40"
              style={{ background: AC }}
            >
              <Send className="w-4 h-4 text-white" />
            </button>
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen(o => !o)}
        className="w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-transform hover:scale-105"
        style={{ background: AC, marginLeft: 'auto', display: 'flex' }}
      >
        {open ? <X className="w-6 h-6 text-white" /> : <Sparkles className="w-6 h-6 text-white" />}
      </button>
    </div>
  )
}
