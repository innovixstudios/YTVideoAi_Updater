'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2, Edit3, Save, X, Loader2, Sparkles, RotateCcw, AlertTriangle } from 'lucide-react'
import { ESTILOS_BUILTIN, detectLengthMentions, type EstiloNarrador } from '@/lib/prompts-narrador'
import EditModal from '@/components/EditModal'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const EMOJIS = ['✍️','🔥','🚀','🎭','😂','🔮','📚','🎬','💀','❤️','⚡','🌙','🗡️','🏆','👁️','🎵','💰','🧠','🌊','🎯']

function DarkInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
      className="w-full h-10 px-3 rounded-xl border outline-none text-sm"
      style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
      onFocus={e => (e.currentTarget.style.borderColor = AC)}
      onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
  )
}

function DarkTextarea({ value, onChange, placeholder, rows = 5 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <textarea value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={rows}
      className="w-full px-3 py-2.5 rounded-xl border outline-none text-sm resize-y leading-relaxed"
      style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
      onFocus={e => (e.currentTarget.style.borderColor = AC)}
      onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
  )
}

function EmojiPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {EMOJIS.map(em => (
        <button key={em} type="button" onClick={() => onChange(em)}
          className="w-8 h-8 rounded-lg text-base transition-all"
          style={{ background: value === em ? 'rgba(43,122,255,0.2)' : 'rgba(240,244,255,0.04)', border: `1px solid ${value === em ? AC : BORDER}` }}>
          {em}
        </button>
      ))}
    </div>
  )
}

function LengthWarning({ prompt }: { prompt: string }) {
  const hits = detectLengthMentions(prompt)
  if (!hits.length) return null
  return (
    <div className="flex gap-2 p-3 rounded-xl" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)' }}>
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#f59e0b' }} />
      <div className="text-[11px] leading-relaxed" style={{ color: '#f59e0b' }}>
        <p className="font-semibold mb-1">Quita la longitud/duración del prompt</p>
        <p style={{ color: 'rgba(245,158,11,0.85)' }}>La duración la define el panel del proyecto, no el prompt. Detectado: {hits.map((h, i) => (
          <span key={i} className="font-mono px-1 rounded mx-0.5" style={{ background: 'rgba(245,158,11,0.15)' }}>{h}</span>
        ))}</p>
      </div>
    </div>
  )
}

type EditState = { emoji: string; nombre: string; prompt: string }
const EMPTY: EditState = { emoji: '✍️', nombre: '', prompt: '' }

export default function MisPromptsPage() {
  const [userPrompts, setUserPrompts] = useState<EstiloNarrador[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<EditState>(EMPTY)
  const [showNew, setShowNew] = useState(false)
  const [newForm, setNewForm] = useState<EditState>(EMPTY)

  const overrideMap = new Map(userPrompts.map(p => [p.id, p]))
  const builtinResolved = ESTILOS_BUILTIN.map(b => overrideMap.get(b.id) ?? b)
  const customOnly = userPrompts.filter(p => !ESTILOS_BUILTIN.find(b => b.id === p.id))

  useEffect(() => { fetchPrompts() }, [])

  async function fetchPrompts() {
    setLoading(true)
    const res = await fetch('/api/prompts-narrador')
    if (res.ok) setUserPrompts(await res.json())
    setLoading(false)
  }

  async function handleSave(id: string) {
    if (detectLengthMentions(editForm.prompt).length) {
      toast('Guardado, pero quita la longitud/duración del prompt — la define el panel.', { icon: '⚠️' })
    }
    setSaving(id)
    const isBuiltin = ESTILOS_BUILTIN.some(b => b.id === id)
    const hasOverride = overrideMap.has(id)
    const method = isBuiltin && !hasOverride ? 'POST' : 'PATCH'
    const res = await fetch('/api/prompts-narrador', {
      method, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...editForm }),
    })
    setSaving(null)
    if (res.ok) { toast.success('Guardado'); setEditingId(null); fetchPrompts() }
    else toast.error('Error al guardar')
  }

  async function handleCreate() {
    if (!newForm.nombre.trim() || !newForm.prompt.trim()) return toast.error('Nombre y prompt requeridos')
    if (detectLengthMentions(newForm.prompt).length) {
      toast('Creado, pero quita la longitud/duración del prompt — la define el panel.', { icon: '⚠️' })
    }
    setSaving('new')
    const res = await fetch('/api/prompts-narrador', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newForm),
    })
    setSaving(null)
    if (res.ok) { setNewForm(EMPTY); setShowNew(false); toast.success('Creado'); fetchPrompts() }
    else toast.error('Error al crear')
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar?')) return
    setDeletingId(id)
    await fetch('/api/prompts-narrador', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    setDeletingId(null); toast.success('Eliminado'); fetchPrompts()
  }

  async function handleRestore(builtin: EstiloNarrador) {
    if (!confirm(`¿Restaurar "${builtin.nombre}" al original?`)) return
    await fetch('/api/prompts-narrador', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: builtin.id }) })
    toast.success('Restaurado'); fetchPrompts()
  }

  function PromptRow({ e, isBuiltin = false }: { e: EstiloNarrador; isBuiltin?: boolean }) {
    const isOverridden = isBuiltin && overrideMap.has(e.id)
    const original = isBuiltin ? ESTILOS_BUILTIN.find(b => b.id === e.id) : null

    return (
      <div className="rounded-2xl border overflow-hidden h-full"
        style={{ borderColor: isOverridden ? 'rgba(245,158,11,0.3)' : BORDER }}>
        <div className="flex flex-col h-full p-4" style={{ background: CARD }}>
          <div className="flex items-start gap-2.5 mb-2">
            <span className="text-xl shrink-0">{e.emoji}</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{e.nombre}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                {isBuiltin && !isOverridden && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'rgba(240,244,255,0.06)', color: MUTED }}>incluido</span>}
                {isOverridden && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'rgba(245,158,11,0.12)', color: '#f59e0b' }}>editado</span>}
              </div>
            </div>
          </div>
          <p className="text-xs leading-relaxed flex-1 line-clamp-3" style={{ color: MUTED }}>{e.prompt}</p>
          <div className="flex items-center justify-end gap-1 mt-3 pt-3 border-t" style={{ borderColor: BORDER }}>
            {isOverridden && original && (
              <button type="button" onClick={() => handleRestore(original)} title="Restaurar" className="p-1.5 rounded-lg hover:opacity-80" style={{ color: '#f59e0b' }}>
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            <button type="button" onClick={() => { setEditingId(e.id); setEditForm({ emoji: e.emoji, nombre: e.nombre, prompt: e.prompt }) }}
              className="p-1.5 rounded-lg hover:opacity-80" style={{ color: MUTED }}>
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            {!isBuiltin && (
              <button type="button" onClick={() => handleDelete(e.id)} disabled={deletingId === e.id}
                className="p-1.5 rounded-lg hover:opacity-80 disabled:opacity-40" style={{ color: 'rgba(239,68,68,0.5)' }}>
                {deletingId === e.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const editingEntity = [...builtinResolved, ...customOnly].find(e => e.id === editingId)
  const editingOriginal = editingId ? ESTILOS_BUILTIN.find(b => b.id === editingId) ?? null : null

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-7xl mx-auto px-6 py-10 space-y-8">
        <div>
          <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-2" style={{ color: AC }}>— Narración —</p>
          <h1 className="font-black text-4xl tracking-tighter mb-2" style={{ lineHeight: 0.9 }}>Mis prompts</h1>
          <p className="text-sm" style={{ color: MUTED }}>Tono y estilo narrativo del guión. Escribe un prompt universal (sin tema ni longitud): la idea y la duración se toman del panel del proyecto al generar.</p>
        </div>

        {/* Builtin */}
        <div className="space-y-3">
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Estilos incluidos</p>
          {loading
            ? <div className="flex items-center gap-2 text-sm py-4" style={{ color: MUTED }}><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</div>
            : (
              <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
                {builtinResolved.map(e => <PromptRow key={e.id} e={e} isBuiltin />)}
              </div>
            )}
        </div>

        {/* Custom */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Mis estilos ({customOnly.length})</p>
            {!showNew && (
              <button type="button" onClick={() => { setShowNew(true); setNewForm(EMPTY) }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border hover:opacity-80"
                style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.3)', color: AC }}>
                <Plus className="w-3.5 h-3.5" /> Nuevo
              </button>
            )}
          </div>

          {showNew && (
            <div className="rounded-2xl border p-5 space-y-4" style={{ background: 'rgba(43,122,255,0.04)', borderColor: 'rgba(43,122,255,0.2)', borderStyle: 'dashed' }}>
              <EmojiPicker value={newForm.emoji} onChange={v => setNewForm(f => ({ ...f, emoji: v }))} />
              <DarkInput value={newForm.nombre} onChange={v => setNewForm(f => ({ ...f, nombre: v }))} placeholder="Nombre del estilo" />
              <DarkTextarea value={newForm.prompt} onChange={v => setNewForm(f => ({ ...f, prompt: v }))} placeholder="Instrucciones de narración para la IA..." />
              <p className="text-[10px] font-mono text-right" style={{ color: 'rgba(240,244,255,0.2)' }}>{newForm.prompt.length} chars</p>
              <LengthWarning prompt={newForm.prompt} />
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setShowNew(false)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm border" style={{ borderColor: BORDER, color: MUTED }}><X className="w-3.5 h-3.5" /> Cancelar</button>
                <button type="button" onClick={handleCreate} disabled={saving === 'new' || !newForm.nombre.trim() || !newForm.prompt.trim()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium disabled:opacity-40" style={{ background: AC, color: '#fff' }}>
                  {saving === 'new' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Guardar
                </button>
              </div>
            </div>
          )}

          {!loading && customOnly.length === 0 && !showNew && (
            <div className="text-center py-10 rounded-2xl border" style={{ borderColor: BORDER, background: CARD }}>
              <Sparkles className="w-7 h-7 mx-auto mb-3" style={{ color: 'rgba(43,122,255,0.3)' }} />
              <p className="text-sm font-medium mb-1">Sin estilos propios</p>
              <p className="text-xs" style={{ color: MUTED }}>Crea tu primer estilo de narrador personalizado</p>
            </div>
          )}
          {customOnly.length > 0 && (
            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
              {customOnly.map(p => <PromptRow key={p.id} e={p} />)}
            </div>
          )}
        </div>
      </div>

      <EditModal
        open={!!editingId}
        title={`Editando: ${editingOriginal?.nombre ?? editingEntity?.nombre ?? ''}`}
        onClose={() => setEditingId(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditingId(null)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border" style={{ borderColor: BORDER, color: MUTED }}><X className="w-3 h-3" /> Cancelar</button>
            <button type="button" onClick={() => editingId && handleSave(editingId)} disabled={saving === editingId}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium disabled:opacity-40" style={{ background: AC, color: '#fff' }}>
              {saving === editingId ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />} Guardar
            </button>
          </>
        }
      >
        <EmojiPicker value={editForm.emoji} onChange={v => setEditForm(f => ({ ...f, emoji: v }))} />
        <div>
          <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Nombre</p>
          <DarkInput value={editForm.nombre} onChange={v => setEditForm(f => ({ ...f, nombre: v }))} placeholder="Nombre del estilo" />
        </div>
        <div>
          <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Instrucciones para el narrador</p>
          <DarkTextarea value={editForm.prompt} onChange={v => setEditForm(f => ({ ...f, prompt: v }))} rows={6} />
          <p className="text-[10px] font-mono mt-1 text-right" style={{ color: 'rgba(240,244,255,0.2)' }}>{editForm.prompt.length} chars</p>
          <div className="mt-2"><LengthWarning prompt={editForm.prompt} /></div>
        </div>
        {editingOriginal && (
          <div className="p-3 rounded-xl" style={{ background: 'rgba(240,244,255,0.02)', border: `1px solid ${BORDER}` }}>
            <p className="text-[9px] font-mono uppercase tracking-wider mb-1" style={{ color: 'rgba(240,244,255,0.2)' }}>Original</p>
            <p className="text-[11px] font-mono leading-relaxed" style={{ color: 'rgba(240,244,255,0.25)' }}>{editingOriginal.prompt.slice(0, 200)}...</p>
          </div>
        )}
      </EditModal>
    </div>
  )
}
