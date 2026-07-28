'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2, Edit3, Save, X, Loader2, Sparkles, RotateCcw } from 'lucide-react'
import { MINIATURAS_BUILTIN, type EstiloMiniatura } from '@/lib/estilos-miniaturas'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const EMOJIS = ['🖼️','🎭','😱','🔮','🚀','🎬','💥','🔥','⚡','👁️','🌊','🎯','💰','🏆','🌙','❤️','💀','🎵','🧠','🌈']

function DarkInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
      className="w-full h-10 px-3 rounded-xl border outline-none text-sm"
      style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
      onFocus={e => (e.currentTarget.style.borderColor = AC)}
      onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
  )
}

function DarkTextarea({ value, onChange, placeholder, rows = 6 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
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

type EditState = { emoji: string; nombre: string; prompt: string }
const EMPTY: EditState = { emoji: '🖼️', nombre: '', prompt: '' }

export default function MisMiniaturasPage() {
  const [userEstilos, setUserEstilos] = useState<EstiloMiniatura[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<EditState>(EMPTY)
  const [showNew, setShowNew] = useState(false)
  const [newForm, setNewForm] = useState<EditState>(EMPTY)

  const overrideMap = new Map(userEstilos.map(e => [e.id, e]))
  const builtinResolved = MINIATURAS_BUILTIN.map(b => overrideMap.get(b.id) ?? b)
  const customOnly = userEstilos.filter(e => !MINIATURAS_BUILTIN.find(b => b.id === e.id))

  useEffect(() => { fetchEstilos() }, [])

  async function fetchEstilos() {
    setLoading(true)
    const res = await fetch('/api/estilos-miniaturas')
    if (res.ok) setUserEstilos(await res.json())
    setLoading(false)
  }

  async function handleSave(id: string) {
    setSaving(id)
    const isBuiltin = MINIATURAS_BUILTIN.some(b => b.id === id)
    const hasOverride = overrideMap.has(id)
    const method = isBuiltin && !hasOverride ? 'POST' : 'PATCH'
    const res = await fetch('/api/estilos-miniaturas', {
      method, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...editForm }),
    })
    setSaving(null)
    if (res.ok) { toast.success('Guardado'); setEditingId(null); fetchEstilos() }
    else toast.error('Error al guardar')
  }

  async function handleCreate() {
    if (!newForm.nombre.trim() || !newForm.prompt.trim()) return toast.error('Nombre y prompt requeridos')
    setSaving('new')
    const res = await fetch('/api/estilos-miniaturas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newForm),
    })
    setSaving(null)
    if (res.ok) { setNewForm(EMPTY); setShowNew(false); toast.success('Creado'); fetchEstilos() }
    else toast.error('Error al crear')
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar?')) return
    setDeletingId(id)
    await fetch('/api/estilos-miniaturas', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    setDeletingId(null); toast.success('Eliminado'); fetchEstilos()
  }

  async function handleRestore(builtin: EstiloMiniatura) {
    if (!confirm(`¿Restaurar "${builtin.nombre}" al original?`)) return
    await fetch('/api/estilos-miniaturas', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: builtin.id }) })
    toast.success('Restaurado'); fetchEstilos()
  }

  function EstiloRow({ e, isBuiltin = false }: { e: EstiloMiniatura; isBuiltin?: boolean }) {
    const isEditing = editingId === e.id
    const isOverridden = isBuiltin && overrideMap.has(e.id)
    const original = isBuiltin ? MINIATURAS_BUILTIN.find(b => b.id === e.id) : null

    return (
      <div className="rounded-2xl border overflow-hidden"
        style={{ borderColor: isEditing ? AC : isOverridden ? 'rgba(245,158,11,0.3)' : BORDER }}>
        {isEditing ? (
          <div className="p-5 space-y-4" style={{ background: 'rgba(43,122,255,0.04)' }}>
            <p className="text-xs font-semibold" style={{ color: AC }}>Editando: {original?.nombre ?? e.nombre}</p>
            <EmojiPicker value={editForm.emoji} onChange={v => setEditForm(f => ({ ...f, emoji: v }))} />
            <div>
              <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Nombre</p>
              <DarkInput value={editForm.nombre} onChange={v => setEditForm(f => ({ ...f, nombre: v }))} placeholder="Nombre del estilo" />
            </div>
            <div>
              <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Prompt para generar conceptos de miniaturas</p>
              <DarkTextarea value={editForm.prompt} onChange={v => setEditForm(f => ({ ...f, prompt: v }))} rows={8} />
              <p className="text-[10px] font-mono mt-1 text-right" style={{ color: 'rgba(240,244,255,0.2)' }}>{editForm.prompt.length} chars</p>
            </div>
            {original && (
              <div className="p-3 rounded-xl" style={{ background: 'rgba(240,244,255,0.02)', border: `1px solid ${BORDER}` }}>
                <p className="text-[9px] font-mono uppercase tracking-wider mb-1" style={{ color: 'rgba(240,244,255,0.2)' }}>Prompt original</p>
                <p className="text-[11px] font-mono leading-relaxed" style={{ color: 'rgba(240,244,255,0.25)' }}>{original.prompt.slice(0, 200)}...</p>
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEditingId(null)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border" style={{ borderColor: BORDER, color: MUTED }}><X className="w-3 h-3" /> Cancelar</button>
              <button type="button" onClick={() => handleSave(e.id)} disabled={saving === e.id}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium disabled:opacity-40" style={{ background: AC, color: '#fff' }}>
                {saving === e.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />} Guardar
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 px-4 py-3.5" style={{ background: CARD }}>
            <span className="text-xl shrink-0">{e.emoji}</span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <p className="text-sm font-semibold truncate">{e.nombre}</p>
                {isBuiltin && !isOverridden && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'rgba(240,244,255,0.06)', color: MUTED }}>incluido</span>}
                {isOverridden && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'rgba(245,158,11,0.12)', color: '#f59e0b' }}>editado</span>}
              </div>
              <p className="text-xs truncate" style={{ color: MUTED }}>{e.prompt.slice(0, 90)}...</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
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
        )}
      </div>
    )
  }

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-3xl mx-auto px-6 py-10 space-y-8">
        <div>
          <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-2" style={{ color: AC }}>— Miniaturas —</p>
          <h1 className="font-black text-4xl tracking-tighter mb-2" style={{ lineHeight: 0.9 }}>Mis miniaturas</h1>
          <p className="text-sm" style={{ color: MUTED }}>Estilo de conceptos de miniaturas. Se elige al generar miniaturas en el paso de guión.</p>
        </div>

        <div className="space-y-3">
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Estilos incluidos</p>
          {loading
            ? <div className="flex items-center gap-2 text-sm py-4" style={{ color: MUTED }}><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</div>
            : builtinResolved.map(e => <EstiloRow key={e.id} e={e} isBuiltin />)}
        </div>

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
              <DarkTextarea value={newForm.prompt} onChange={v => setNewForm(f => ({ ...f, prompt: v }))}
                placeholder="Prompt completo para generar conceptos de miniaturas..." rows={7} />
              <p className="text-[10px] font-mono text-right" style={{ color: 'rgba(240,244,255,0.2)' }}>{newForm.prompt.length} chars</p>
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
              <p className="text-xs" style={{ color: MUTED }}>Crea tu propio estilo de miniaturas</p>
            </div>
          )}
          {customOnly.map(e => <EstiloRow key={e.id} e={e} />)}
        </div>
      </div>
    </div>
  )
}
