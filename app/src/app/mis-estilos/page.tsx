'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { Plus, Trash2, Edit3, Save, X, Loader2, Sparkles, RotateCcw, Upload, ImageIcon } from 'lucide-react'
import { ESTILOS_VISUALES, type EstiloVisual } from '@/lib/estilos'
import EditModal from '@/components/EditModal'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const EMOJIS = ['🎨','📷','🖊️','🎌','💥','🖌️','🧊','👾','✏️','🌿','🔴','🌈','🖼️','🌑','🎬','🔥','⚡','🌙','🎭','💀']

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

type EditState = { emoji: string; label: string; promptSuffix: string; negative: string; coverPrompt: string; personajePrompt: string; miniaturaPrompt: string; esRealista: boolean }
const EMPTY: EditState = { emoji: '🎨', label: '', promptSuffix: '', negative: '', coverPrompt: '', personajePrompt: '', miniaturaPrompt: '', esRealista: false }

function EstiloCard({ e, isBuiltin, isOverridden, original, deletingId, generatingCover, coverUrl,
  onStartEdit, onGenerateCover, onRestore, onDelete }: {
  e: EstiloVisual; isBuiltin: boolean; isOverridden: boolean; original: EstiloVisual | null
  deletingId: string | null; generatingCover: string | null; coverUrl: string | null
  onStartEdit: () => void
  onGenerateCover: () => void; onRestore: () => void; onDelete: () => void
}) {
  const isGeneratingCover = generatingCover === e.id

  return (
    <div className="group relative rounded-2xl border overflow-hidden aspect-square transition-all hover:-translate-y-0.5"
      style={{ borderColor: isOverridden ? 'rgba(245,158,11,0.3)' : BORDER, background: 'linear-gradient(135deg, rgba(43,122,255,0.08), rgba(43,122,255,0.02))' }}>
      {coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverUrl} alt={e.label} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center" style={{ color: 'rgba(240,244,255,0.15)' }}>
          <span className="text-4xl">{e.emoji}</span>
        </div>
      )}
      {/* Bottom gradient for text legibility */}
      <div className="absolute inset-0 z-10"
        style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.45) 45%, transparent 75%)' }} />

      {/* Top-right actions (hover reveal) */}
      <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
        <button type="button" onClick={onGenerateCover} disabled={isGeneratingCover}
          title={coverUrl ? 'Regenerar portada' : 'Generar portada'}
          className="p-1.5 rounded-lg backdrop-blur-sm hover:opacity-80 disabled:opacity-50" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
          {isGeneratingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
        </button>
        {isOverridden && original && (
          <button type="button" onClick={onRestore} title="Restaurar original"
            className="p-1.5 rounded-lg backdrop-blur-sm hover:opacity-80" style={{ background: 'rgba(0,0,0,0.6)', color: '#f59e0b' }}>
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
        <button type="button" onClick={onStartEdit}
          title="Editar" className="p-1.5 rounded-lg backdrop-blur-sm hover:opacity-80" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
          <Edit3 className="w-3.5 h-3.5" />
        </button>
        {!isBuiltin && (
          <button type="button" onClick={onDelete} disabled={deletingId === e.id}
            title="Eliminar" className="p-1.5 rounded-lg backdrop-blur-sm hover:opacity-80 disabled:opacity-40" style={{ background: 'rgba(0,0,0,0.6)', color: '#f87171' }}>
            {deletingId === e.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Bottom text over gradient */}
      <div className="absolute bottom-0 left-0 right-0 p-3 z-20 space-y-1">
        <div className="flex items-center gap-1.5">
          {isBuiltin && !isOverridden && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded" style={{ background: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.7)' }}>incluido</span>}
          {isOverridden && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded" style={{ background: 'rgba(245,158,11,0.25)', color: '#fbbf24' }}>editado</span>}
        </div>
        <p className="text-sm font-bold leading-tight truncate" style={{ color: '#fff' }}>{e.emoji} {e.label}</p>
        <p className="text-[11px] line-clamp-2 leading-snug" style={{ color: 'rgba(255,255,255,0.55)' }}>{e.promptSuffix}</p>
      </div>
    </div>
  )
}

export default function MisEstilosPage() {
  const [userEstilos, setUserEstilos] = useState<EstiloVisual[]>([])
  const [covers, setCovers] = useState<Record<string, string>>({})
  const [coverVersions, setCoverVersions] = useState<Record<string, number>>({})
  const [generatingCover, setGeneratingCover] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<EditState>(EMPTY)
  const [showNew, setShowNew] = useState(false)
  const [newForm, setNewForm] = useState<EditState>(EMPTY)
  const [analyzingImg, setAnalyzingImg] = useState(false)
  const [stolenPreview, setStolenPreview] = useState<string | null>(null)

  const overrideMap = new Map(userEstilos.map(e => [e.id, e]))
  const builtinResolved = ESTILOS_VISUALES.map(b => overrideMap.get(b.id) ?? b)
  const customOnly = userEstilos.filter(e => !ESTILOS_VISUALES.find(b => b.id === e.id))
  const editingEntity = [...builtinResolved, ...customOnly].find(e => e.id === editingId)
  const editingOriginal = editingId ? ESTILOS_VISUALES.find(b => b.id === editingId) ?? null : null

  useEffect(() => { fetchEstilos() }, [])

  async function fetchEstilos() {
    setLoading(true)
    const [estRes, covRes] = await Promise.all([
      fetch('/api/estilos-visuales'),
      fetch('/api/estilos-visuales/covers'),
    ])
    if (estRes.ok) setUserEstilos(await estRes.json())
    if (covRes.ok) setCovers(await covRes.json())
    setLoading(false)
  }

  async function handleSave(id: string) {
    setSaving(id)
    const isBuiltin = ESTILOS_VISUALES.some(b => b.id === id)
    const hasOverride = overrideMap.has(id)
    const method = isBuiltin && !hasOverride ? 'POST' : 'PATCH'
    const res = await fetch('/api/estilos-visuales', {
      method, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...editForm }),
    })
    setSaving(null)
    if (res.ok) { toast.success('Guardado'); setEditingId(null); fetchEstilos() }
    else toast.error('Error al guardar')
  }

  async function handleGenerateCover(e: EstiloVisual) {
    setGeneratingCover(e.id)
    const res = await fetch('/api/generate/estilo-cover', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estiloId: e.id, promptSuffix: e.promptSuffix, coverPrompt: e.coverPrompt }),
    })
    const data = await res.json()
    setGeneratingCover(null)
    if (data.filename) {
      setCovers(c => ({ ...c, [e.id]: data.filename }))
      setCoverVersions(v => ({ ...v, [e.id]: Date.now() }))
      toast.success('Portada generada')
    } else {
      apiErrorToast(data.error || 'Error al generar portada')
    }
  }

  async function handleStealStyle(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setStolenPreview(URL.createObjectURL(file))
    setAnalyzingImg(true)
    const fd = new FormData()
    fd.append('imagen', file)
    const res = await fetch('/api/generate/estilo-from-image', { method: 'POST', body: fd })
    const data = await res.json()
    setAnalyzingImg(false)
    if (data.promptSuffix) {
      setNewForm(f => ({ ...f, label: f.label.trim() ? f.label : data.label, promptSuffix: data.promptSuffix }))
      toast.success('Estilo extraído de la imagen — revisá y ajustá el prompt')
    } else {
      apiErrorToast(data.error || 'Error al analizar la imagen')
    }
    e.target.value = ''
  }

  async function handleCreate() {
    if (!newForm.label.trim() || !newForm.promptSuffix.trim()) return toast.error('Nombre y prompt requeridos')
    setSaving('new')
    const res = await fetch('/api/estilos-visuales', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newForm),
    })
    setSaving(null)
    if (res.ok) { setNewForm(EMPTY); setShowNew(false); toast.success('Creado'); fetchEstilos() }
    else toast.error('Error al crear')
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar?')) return
    setDeletingId(id)
    await fetch('/api/estilos-visuales', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    setDeletingId(null); toast.success('Eliminado'); fetchEstilos()
  }

  async function handleRestore(builtin: EstiloVisual) {
    if (!confirm(`¿Restaurar "${builtin.label}" al original?`)) return
    await fetch('/api/estilos-visuales', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: builtin.id }) })
    toast.success('Restaurado'); fetchEstilos()
  }

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-6xl mx-auto px-6 py-10 space-y-8">
        <div>
          <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-2" style={{ color: AC }}>— Imágenes —</p>
          <h1 className="font-black text-4xl tracking-tighter mb-2" style={{ lineHeight: 0.9 }}>Mis estilos</h1>
          <p className="text-sm" style={{ color: MUTED }}>Estilo visual de las imágenes generadas. Se aplica en el paso de imágenes.</p>
        </div>

        {/* Builtin */}
        <div className="space-y-3">
          <p className="text-[10px] font-mono uppercase tracking-[0.18em]" style={{ color: 'rgba(240,244,255,0.25)' }}>Estilos incluidos</p>
          {loading ? (
            <div className="flex items-center gap-2 text-sm py-4" style={{ color: MUTED }}><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {builtinResolved.map(e => {
                const original = ESTILOS_VISUALES.find(b => b.id === e.id) ?? null
                const isOverridden = overrideMap.has(e.id)
                const coverFile = covers[e.id]
                const coverUrl = coverFile ? `/api/files/estilo-cover?filename=${coverFile}&t=${coverVersions[e.id] ?? 0}` : null
                return (
                  <EstiloCard key={e.id} e={e} isBuiltin
                    isOverridden={isOverridden} original={original}
                    deletingId={deletingId} generatingCover={generatingCover} coverUrl={coverUrl}
                    onStartEdit={() => { setEditingId(e.id); setEditForm({ emoji: e.emoji, label: e.label, promptSuffix: e.promptSuffix, negative: e.negative ?? '', coverPrompt: e.coverPrompt ?? '', personajePrompt: e.personajePrompt ?? '', miniaturaPrompt: e.miniaturaPrompt ?? '', esRealista: !!e.esRealista }) }}
                    onGenerateCover={() => handleGenerateCover(e)}
                    onRestore={() => original && handleRestore(original)}
                    onDelete={() => handleDelete(e.id)} />
                )
              })}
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
              {/* Robar estilo de una imagen */}
              <div className="rounded-xl p-3 flex items-center gap-3" style={{ background: 'rgba(43,122,255,0.06)', border: '1px solid rgba(43,122,255,0.15)' }}>
                {stolenPreview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={stolenPreview} alt="referencia" className="w-14 h-14 rounded-lg object-cover border shrink-0" style={{ borderColor: BORDER }} />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold mb-0.5" style={{ color: AC }}>Robar estilo de una imagen</p>
                  <p className="text-[11px]" style={{ color: MUTED }}>Subí una imagen de referencia — la IA lee su ADN visual (técnica, línea, color, luz) y arma el prompt del estilo.</p>
                </div>
                <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-all hover:opacity-80 shrink-0"
                  style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                  {analyzingImg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {analyzingImg ? 'Analizando...' : 'Subir imagen'}
                  <input type="file" accept="image/*" className="hidden" onChange={handleStealStyle} disabled={analyzingImg} />
                </label>
              </div>
              <EmojiPicker value={newForm.emoji} onChange={v => setNewForm(f => ({ ...f, emoji: v }))} />
              <DarkInput value={newForm.label} onChange={v => setNewForm(f => ({ ...f, label: v }))} placeholder="Nombre del estilo" />
              <DarkTextarea value={newForm.promptSuffix} onChange={v => setNewForm(f => ({ ...f, promptSuffix: v }))} placeholder="Prompt visual para las imágenes..." />
              <DarkInput value={newForm.negative} onChange={v => setNewForm(f => ({ ...f, negative: v }))} placeholder="Negative prompt (opcional)" />
              <DarkInput value={newForm.coverPrompt} onChange={v => setNewForm(f => ({ ...f, coverPrompt: v }))} placeholder="Descripción de la portada (opcional) — qué mostrar en la miniatura" />
              <DarkTextarea value={newForm.personajePrompt} onChange={v => setNewForm(f => ({ ...f, personajePrompt: v }))} rows={4}
                placeholder="Personaje fijo (opcional) — si lo llenás, los proyectos nuevos con este estilo usan este personaje tal cual" />
              <DarkTextarea value={newForm.miniaturaPrompt} onChange={v => setNewForm(f => ({ ...f, miniaturaPrompt: v }))} rows={4}
                placeholder="Prompt miniatura (opcional) — reemplaza el prompt que genera el sistema al crear la imagen de la miniatura" />
              <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: MUTED }}>
                <input type="checkbox" checked={newForm.esRealista} onChange={e => setNewForm(f => ({ ...f, esRealista: e.target.checked }))} />
                Es un estilo realista/fotográfico (habilita elegir personajes reales del banco en Modo Masivo → Diálogos)
              </label>
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setShowNew(false)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm border" style={{ borderColor: BORDER, color: MUTED }}><X className="w-3.5 h-3.5" /> Cancelar</button>
                <button type="button" onClick={handleCreate} disabled={saving === 'new' || !newForm.label.trim() || !newForm.promptSuffix.trim()}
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
              <p className="text-xs" style={{ color: MUTED }}>Crea tu primer estilo visual personalizado</p>
            </div>
          )}
          {customOnly.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {customOnly.map(e => {
                const coverFile = covers[e.id]
                const coverUrl = coverFile ? `/api/files/estilo-cover?filename=${coverFile}&t=${coverVersions[e.id] ?? 0}` : null
                return (
                  <EstiloCard key={e.id} e={e} isBuiltin={false}
                    isOverridden={false} original={null}
                    deletingId={deletingId} generatingCover={generatingCover} coverUrl={coverUrl}
                    onStartEdit={() => { setEditingId(e.id); setEditForm({ emoji: e.emoji, label: e.label, promptSuffix: e.promptSuffix, negative: e.negative ?? '', coverPrompt: e.coverPrompt ?? '', personajePrompt: e.personajePrompt ?? '', miniaturaPrompt: e.miniaturaPrompt ?? '', esRealista: !!e.esRealista }) }}
                    onGenerateCover={() => handleGenerateCover(e)}
                    onRestore={() => {}}
                    onDelete={() => handleDelete(e.id)} />
                )
              })}
            </div>
          )}
        </div>
      </div>

      <EditModal
        open={!!editingId}
        title={`Editando: ${editingOriginal?.label ?? editingEntity?.label ?? ''}`}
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
          <DarkInput value={editForm.label} onChange={v => setEditForm(f => ({ ...f, label: v }))} placeholder="Ej: Realista oscuro" />
        </div>
        <div>
          <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Prompt visual (se añade a cada imagen generada)</p>
          <DarkTextarea value={editForm.promptSuffix} onChange={v => setEditForm(f => ({ ...f, promptSuffix: v }))} rows={6}
            placeholder="Describe el estilo: técnica, iluminación, colores, acabado, referencias..." />
          <p className="text-[10px] font-mono mt-1 text-right" style={{ color: 'rgba(240,244,255,0.2)' }}>{editForm.promptSuffix.length} chars</p>
        </div>
        <div>
          <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Negative prompt (opcional)</p>
          <DarkInput value={editForm.negative} onChange={v => setEditForm(f => ({ ...f, negative: v }))} placeholder="blurry, deformed, watermark, text..." />
        </div>
        <div>
          <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Descripción de la portada (opcional)</p>
          <DarkInput value={editForm.coverPrompt} onChange={v => setEditForm(f => ({ ...f, coverPrompt: v }))} placeholder="Ej: un dragón volando sobre una ciudad — qué mostrar en la miniatura de este estilo" />
        </div>
        <div>
          <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Personaje fijo (opcional)</p>
          <DarkTextarea value={editForm.personajePrompt} onChange={v => setEditForm(f => ({ ...f, personajePrompt: v }))} rows={4}
            placeholder="Si pegás un prompt de personaje acá, los proyectos nuevos con este estilo usan ESE personaje tal cual, en vez de que la IA invente uno." />
          <p className="text-[10px] mt-1" style={{ color: 'rgba(240,244,255,0.2)' }}>Vacío = la IA genera el protagonista como siempre.</p>
        </div>
        <div>
          <p className="text-[10px] font-mono mb-1.5" style={{ color: MUTED }}>Prompt miniatura (opcional)</p>
          <DarkTextarea value={editForm.miniaturaPrompt} onChange={v => setEditForm(f => ({ ...f, miniaturaPrompt: v }))} rows={4}
            placeholder="El prompt exacto que se usa para generar la imagen de la miniatura con este estilo — reemplaza al del sistema." />
          <p className="text-[10px] mt-1" style={{ color: 'rgba(240,244,255,0.2)' }}>Vacío = se usa el prompt que genera el sistema (el del concepto de miniatura).</p>
        </div>
        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: MUTED }}>
          <input type="checkbox" checked={editForm.esRealista} onChange={e => setEditForm(f => ({ ...f, esRealista: e.target.checked }))} />
          Es un estilo realista/fotográfico (habilita elegir personajes reales del banco en Modo Masivo → Diálogos)
        </label>
        {editingOriginal && (
          <div className="p-3 rounded-xl" style={{ background: 'rgba(240,244,255,0.02)', border: `1px solid ${BORDER}` }}>
            <p className="text-[9px] font-mono uppercase tracking-wider mb-1" style={{ color: 'rgba(240,244,255,0.2)' }}>Prompt original</p>
            <p className="text-[11px] font-mono leading-relaxed" style={{ color: 'rgba(240,244,255,0.25)' }}>{editingOriginal.promptSuffix.slice(0, 220)}...</p>
          </div>
        )}
      </EditModal>
    </div>
  )
}
