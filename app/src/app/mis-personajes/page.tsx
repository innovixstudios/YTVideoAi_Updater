'use client'
import { useState, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2, Edit2, Check, X, Upload, User, Package, MapPin, Wand2, Loader2, FileUp, FolderInput } from 'lucide-react'
import { GlowCard } from '@/components/ui/spotlight-card'
import type { Asset, AssetTipo } from '@/lib/assets'
import { TIPO_LABEL, TIPO_EMOJI } from '@/lib/assets'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const TIPO_ICON: Record<AssetTipo, React.ReactNode> = {
  personaje: <User className="w-4 h-4" />,
  objeto: <Package className="w-4 h-4" />,
  locacion: <MapPin className="w-4 h-4" />,
}

const TIPOS: AssetTipo[] = ['personaje', 'objeto', 'locacion']

function toSlug(s: string) {
  return s.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '_').replace(/[^\w_]/g, '')
}

interface FormState {
  id?: string
  alias: string
  nombre: string
  tipo: AssetTipo
  prompt: string
  imagenFile?: string
  previewUrl?: string
  newFile?: File
}

const EMPTY: FormState = { alias: '', nombre: '', tipo: 'personaje', prompt: '' }

export default function MisPersonajesPage() {
  const [assets, setAssets] = useState<Asset[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<FormState | null>(null)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importing, setImporting] = useState(false)
  const importFileRef = useRef<HTMLInputElement>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkFolder, setLinkFolder] = useState('')
  const [linking, setLinking] = useState(false)
  const [filtro, setFiltro] = useState<{ edad: string; genero: string; etnia: string; nivelEconomico: string; rol: string; estiloArte: string }>({ edad: '', genero: '', etnia: '', nivelEconomico: '', rol: '', estiloArte: '' })

  useEffect(() => {
    fetch('/api/assets').then(r => r.json()).then(data => { setAssets(data); setLoading(false) })
  }, [])

  function openNew() {
    setForm({ ...EMPTY })
  }

  function openEdit(a: Asset) {
    setForm({
      id: a.id,
      alias: a.alias,
      nombre: a.nombre,
      tipo: a.tipo,
      prompt: a.prompt,
      imagenFile: a.imagenFile,
      previewUrl: a.imagenFile ? `/api/assets/image?file=${a.imagenFile}` : a.imagenFileExterno ? `/api/assets/image-externo?id=${a.id}` : undefined,
    })
  }

  function handleAliasChange(val: string) {
    setForm(f => f ? { ...f, alias: val, nombre: toSlug(val) } : f)
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setForm(f => f ? { ...f, newFile: file, previewUrl: URL.createObjectURL(file) } : f)
  }

  async function handleGenerateImage() {
    if (!form) return
    if (!form.prompt.trim()) return toast.error('Escribe primero el prompt de descripción visual')
    setGenerating(true)
    try {
      const res = await fetch('/api/assets/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: form.prompt }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0))
      const file = new File([bytes], 'generado.png', { type: 'image/png' })
      setForm(f => f ? { ...f, newFile: file, previewUrl: `data:image/png;base64,${data.base64}` } : f)
      toast.success('Imagen generada — fondo blanco, lista para guardar')
    } catch (e) { toast.error(String(e)) }
    setGenerating(false)
  }

  async function handleSave() {
    if (!form) return
    if (!form.alias.trim()) return toast.error('Escribe un nombre')
    if (!form.prompt.trim() && !form.imagenFile && !form.newFile) return toast.error('Agrega un prompt o imagen de referencia')
    setSaving(true)
    try {
      const fd = new FormData()
      if (form.id) fd.append('id', form.id)
      fd.append('alias', form.alias.trim())
      fd.append('nombre', form.nombre || toSlug(form.alias))
      fd.append('tipo', form.tipo)
      fd.append('prompt', form.prompt)
      if (form.newFile) fd.append('imagen', form.newFile)
      const res = await fetch('/api/assets', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setAssets(prev => {
        const idx = prev.findIndex(a => a.id === data.id)
        if (idx >= 0) { const n = [...prev]; n[idx] = data; return n }
        return [...prev, data]
      })
      setForm(null)
      toast.success(form.id ? 'Asset actualizado' : 'Asset creado')
    } catch (e) { toast.error(String(e)) }
    setSaving(false)
  }

  async function handleDelete(id: string) {
    setDeleting(id)
    const res = await fetch('/api/assets', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    if (res.ok) { setAssets(prev => prev.filter(a => a.id !== id)); toast.success('Eliminado') }
    else toast.error('Error al eliminar')
    setDeleting(null)
  }

  const byTipo = (tipo: AssetTipo) => assets.filter(a => a.tipo === tipo)

  const personajes = byTipo('personaje')
  const opciones = (campo: 'edad' | 'genero' | 'etnia' | 'nivelEconomico' | 'rol' | 'estiloArte') =>
    [...new Set(personajes.map(a => a[campo]).filter(v => v && v !== 'neutral'))] as string[]
  const personajesFiltrados = personajes.filter(a =>
    (!filtro.edad || a.edad === filtro.edad) &&
    (!filtro.genero || a.genero === filtro.genero) &&
    (!filtro.etnia || a.etnia === filtro.etnia) &&
    (!filtro.nivelEconomico || a.nivelEconomico === filtro.nivelEconomico) &&
    (!filtro.rol || a.rol === filtro.rol) &&
    (!filtro.estiloArte || a.estiloArte === filtro.estiloArte)
  )
  const hayFiltrosActivos = !!(filtro.edad || filtro.genero || filtro.etnia || filtro.nivelEconomico || filtro.rol || filtro.estiloArte)

  async function handleImport() {
    if (!importText.trim()) return toast.error('Pegá el texto con los personajes')
    setImporting(true)
    try {
      const res = await fetch('/api/assets/import-personajes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: importText }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const fresh = await (await fetch('/api/assets')).json()
      setAssets(fresh)
      setImportText('')
      setImportOpen(false)
      toast.success(`${data.creados} personaje${data.creados === 1 ? '' : 's'} importado${data.creados === 1 ? '' : 's'}`)
    } catch (e) { toast.error(String(e)) }
    setImporting(false)
  }

  async function handleLinkFolder() {
    if (!linkFolder.trim()) return toast.error('Pegá la ruta de la carpeta')
    setLinking(true)
    try {
      const res = await fetch('/api/assets/link-images-folder', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: linkFolder }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const fresh = await (await fetch('/api/assets')).json()
      setAssets(fresh)
      setLinkOpen(false)
      setLinkFolder('')
      const detalle = data.sinMatch?.length ? ` — ${data.sinMatch.length} sin personaje que coincida` : ''
      toast.success(`${data.vinculados} imagen${data.vinculados === 1 ? '' : 'es'} vinculada${data.vinculados === 1 ? '' : 's'}${detalle}`)
    } catch (e) { toast.error(String(e)) }
    setLinking(false)
  }

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="max-w-[1600px] mx-auto px-6 py-8 space-y-8">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Mis personajes</h1>
            <p className="text-sm mt-1" style={{ color: MUTED }}>
              Menciónalos con <code className="px-1.5 py-0.5 rounded text-xs" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}>@nombre</code> en tus ideas y guiones
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setLinkOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border font-semibold text-sm transition-all hover:opacity-80"
              style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}>
              <FolderInput className="w-4 h-4" /> Vincular carpeta de imágenes
            </button>
            <button onClick={() => setImportOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border font-semibold text-sm transition-all hover:opacity-80"
              style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}>
              <FileUp className="w-4 h-4" /> Importar personajes
            </button>
            <button onClick={openNew}
              className="flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              <Plus className="w-4 h-4" /> Nuevo asset
            </button>
          </div>
        </div>

        {/* Link folder modal */}
        {linkOpen && (
          <div className="rounded-2xl border p-6 space-y-4" style={{ background: 'rgba(43,122,255,0.04)', borderColor: 'rgba(43,122,255,0.2)' }}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Vincular carpeta de imágenes</h2>
              <button onClick={() => setLinkOpen(false)} style={{ color: MUTED }}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs" style={{ color: MUTED }}>
              Pegá la ruta completa de la carpeta donde tenés las imágenes (ej. <code className="px-1 py-0.5 rounded" style={{ background: 'rgba(240,244,255,0.06)' }}>C:\Users\vos\Desktop\personajes</code>). No se copia ni sube nada — el programa lee las imágenes desde ahí y las asocia al personaje cuyo nombre coincide con el del archivo (ej. <code className="px-1 py-0.5 rounded" style={{ background: 'rgba(240,244,255,0.06)' }}>Camila.png</code> → personaje &quot;Camila&quot;).
            </p>
            <input
              value={linkFolder}
              onChange={e => setLinkFolder(e.target.value)}
              placeholder={'C:\\Users\\vos\\Desktop\\personajes'}
              className="w-full px-3 py-2.5 rounded-xl border text-sm outline-none font-mono"
              style={{ background: 'rgba(240,244,255,0.03)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
            />
            <div className="flex gap-2">
              <button onClick={handleLinkFolder} disabled={linking}
                className="flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: AC, color: '#fff' }}>
                {linking ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderInput className="w-4 h-4" />}
                {linking ? 'Vinculando...' : 'Vincular'}
              </button>
              <button onClick={() => setLinkOpen(false)} className="px-4 py-2 rounded-xl text-sm transition-all hover:opacity-70" style={{ color: MUTED }}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Import modal */}
        {importOpen && (
          <div className="rounded-2xl border p-6 space-y-4" style={{ background: 'rgba(43,122,255,0.04)', borderColor: 'rgba(43,122,255,0.2)' }}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Importar personajes en bloque</h2>
              <button onClick={() => setImportOpen(false)} style={{ color: MUTED }}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs" style={{ color: MUTED }}>
              Pegá el texto con formato <code className="px-1 py-0.5 rounded" style={{ background: 'rgba(240,244,255,0.06)' }}>Nombre. resto del prompt</code> (todo en una línea), un personaje por bloque separado por línea en blanco. Cada uno se clasifica automáticamente (edad/género/etnia/nivel económico) para poder filtrarlos después.
            </p>
            <textarea
              value={importText}
              onChange={e => setImportText(e.target.value)}
              rows={10}
              placeholder={'Andrés. a 34-year-old man, slender build...\n\nMin-jun. a 28-year-old man, athletic build...'}
              className="w-full px-3 py-2.5 rounded-xl border text-sm outline-none resize-y font-mono"
              style={{ background: 'rgba(240,244,255,0.03)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
            />
            <div className="flex gap-2">
              <button onClick={() => importFileRef.current?.click()}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
                style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}>
                <Upload className="w-3.5 h-3.5" /> Subir archivo .txt
              </button>
              <input ref={importFileRef} type="file" accept=".txt,text/plain" className="hidden"
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  file.text().then(setImportText)
                  e.target.value = ''
                }} />
            </div>
            <div className="flex gap-2">
              <button onClick={handleImport} disabled={importing}
                className="flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: AC, color: '#fff' }}>
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                {importing ? 'Importando y clasificando...' : 'Importar'}
              </button>
              <button onClick={() => setImportOpen(false)} className="px-4 py-2 rounded-xl text-sm transition-all hover:opacity-70" style={{ color: MUTED }}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Form modal */}
        {form && (
          <div className="rounded-2xl border p-6 space-y-4" style={{ background: 'rgba(43,122,255,0.04)', borderColor: 'rgba(43,122,255,0.2)' }}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">{form.id ? 'Editar asset' : 'Nuevo asset'}</h2>
              <button onClick={() => setForm(null)} style={{ color: MUTED }}><X className="w-4 h-4" /></button>
            </div>

            {/* Tipo */}
            <div className="flex gap-2">
              {TIPOS.map(t => (
                <button key={t} onClick={() => setForm(f => f ? { ...f, tipo: t } : f)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm font-medium transition-all"
                  style={{
                    background: form.tipo === t ? 'rgba(43,122,255,0.1)' : 'transparent',
                    borderColor: form.tipo === t ? AC : BORDER,
                    color: form.tipo === t ? AC : MUTED,
                  }}>
                  {TIPO_ICON[t]} {TIPO_LABEL[t]}
                </button>
              ))}
            </div>

            {/* Nombre / alias */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-mono uppercase tracking-wider" style={{ color: MUTED }}>Nombre visible</label>
                <input
                  value={form.alias}
                  onChange={e => handleAliasChange(e.target.value)}
                  placeholder="Ej: Juan García"
                  className="w-full px-3 py-2 rounded-xl border text-sm outline-none"
                  style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-mono uppercase tracking-wider" style={{ color: MUTED }}>Mención <span style={{ color: AC }}>@slug</span></label>
                <div className="flex items-center gap-1 px-3 py-2 rounded-xl border text-sm"
                  style={{ background: 'rgba(240,244,255,0.02)', borderColor: BORDER, color: MUTED }}>
                  <span style={{ color: AC }}>@</span>
                  <input
                    value={form.nombre}
                    onChange={e => setForm(f => f ? { ...f, nombre: toSlug(e.target.value) } : f)}
                    className="bg-transparent outline-none flex-1"
                    style={{ color: TXT, colorScheme: 'dark' }}
                    placeholder="juan_garcia"
                  />
                </div>
              </div>
            </div>

            {/* Prompt */}
            <div className="space-y-1.5">
              <label className="text-xs font-mono uppercase tracking-wider" style={{ color: MUTED }}>Prompt de descripción visual</label>
              <textarea
                value={form.prompt}
                onChange={e => setForm(f => f ? { ...f, prompt: e.target.value } : f)}
                rows={4}
                placeholder="Describe visualmente: apariencia, ropa, rasgos distintivos, estilo. Este texto se inyecta en los prompts de imagen cuando mencionas @nombre."
                className="w-full px-3 py-2.5 rounded-xl border text-sm outline-none resize-none"
                style={{ background: 'rgba(240,244,255,0.03)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
              />
            </div>

            {/* Reference image */}
            <div className="space-y-1.5">
              <label className="text-xs font-mono uppercase tracking-wider" style={{ color: MUTED }}>Imagen de referencia <span style={{ color: 'rgba(240,244,255,0.2)' }}>(opcional)</span></label>
              <div className="flex items-center gap-3">
                {form.previewUrl && (
                  <img src={form.previewUrl} alt="preview"
                    className="w-16 h-16 rounded-xl object-cover border"
                    style={{ borderColor: BORDER }} />
                )}
                <button onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border text-sm transition-all hover:opacity-80"
                  style={{ borderColor: BORDER, color: MUTED, background: 'rgba(240,244,255,0.03)' }}>
                  <Upload className="w-3.5 h-3.5" />
                  {form.previewUrl ? 'Cambiar imagen' : 'Subir imagen'}
                </button>
                <button onClick={handleGenerateImage} disabled={generating || !form.prompt.trim()}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all hover:opacity-80 disabled:opacity-40"
                  style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                  {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  {generating ? 'Generando...' : `Generar ${TIPO_LABEL[form.tipo].toLowerCase()}`}
                </button>
                {form.previewUrl && (
                  <button onClick={() => setForm(f => f ? { ...f, previewUrl: undefined, newFile: undefined, imagenFile: undefined } : f)}
                    className="text-xs" style={{ color: MUTED }}>Quitar</button>
                )}
              </div>
              <p className="text-xs" style={{ color: 'rgba(240,244,255,0.2)' }}>
                &quot;Generar&quot; usa el prompt de arriba y crea una foto de referencia sobre fondo blanco, lista para guardar.
              </p>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </div>

            <div className="flex gap-2 pt-1">
              <button onClick={handleSave} disabled={saving}
                className="flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: AC, color: '#fff' }}>
                <Check className="w-4 h-4" />
                {saving ? 'Guardando...' : 'Guardar'}
              </button>
              <button onClick={() => setForm(null)} className="px-4 py-2 rounded-xl text-sm transition-all hover:opacity-70" style={{ color: MUTED }}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="text-center py-12" style={{ color: MUTED }}>Cargando...</div>
        ) : assets.length === 0 && !form ? (
          <div className="rounded-2xl border border-dashed py-16 text-center space-y-3" style={{ borderColor: BORDER }}>
            <p className="text-4xl">🧑</p>
            <p className="font-semibold" style={{ color: TXT }}>Sin assets todavía</p>
            <p className="text-sm" style={{ color: MUTED }}>
              Crea personajes, objetos y locaciones para mencionarlos con @nombre en tus ideas
            </p>
            <button onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm mt-2 transition-all hover:opacity-90"
              style={{ background: AC, color: '#fff' }}>
              <Plus className="w-4 h-4" /> Crear primer asset
            </button>
          </div>
        ) : (
          TIPOS.map(tipo => {
            const list = tipo === 'personaje' ? personajesFiltrados : byTipo(tipo)
            if (!byTipo(tipo).length) return null
            return (
              <div key={tipo} className="space-y-3">
                <div className="flex items-center gap-2">
                  <span>{TIPO_EMOJI[tipo]}</span>
                  <h2 className="font-bold text-sm uppercase tracking-wider" style={{ color: MUTED }}>
                    {TIPO_LABEL[tipo]}s
                  </h2>
                  <span className="text-xs px-1.5 py-0.5 rounded font-mono" style={{ background: 'rgba(240,244,255,0.06)', color: MUTED }}>
                    {tipo === 'personaje' && hayFiltrosActivos ? `${list.length}/${byTipo(tipo).length}` : list.length}
                  </span>
                </div>

                {tipo === 'personaje' && personajes.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {([
                      ['edad', 'Edad'], ['genero', 'Género'], ['etnia', 'Etnia'], ['nivelEconomico', 'Nivel económico'], ['rol', 'Rol'], ['estiloArte', 'Estilo de arte'],
                    ] as const).map(([campo, label]) => {
                      const opts = opciones(campo)
                      if (!opts.length) return null
                      return (
                        <select key={campo} value={filtro[campo]}
                          onChange={e => setFiltro(f => ({ ...f, [campo]: e.target.value }))}
                          className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                          style={{ background: 'rgba(240,244,255,0.03)', borderColor: filtro[campo] ? AC : BORDER, color: filtro[campo] ? AC : MUTED, colorScheme: 'dark' }}>
                          <option value="">{label}</option>
                          {opts.map(o => <option key={o} value={o}>{o}</option>)}
                        </select>
                      )
                    })}
                    {hayFiltrosActivos && (
                      <button onClick={() => setFiltro({ edad: '', genero: '', etnia: '', nivelEconomico: '', rol: '', estiloArte: '' })}
                        className="px-2.5 py-1.5 rounded-lg text-xs transition-all hover:opacity-70" style={{ color: MUTED }}>
                        Limpiar filtros
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3">
                  {list.map(a => (
                    <GlowCard key={a.id} glowColor="blue" onClick={() => openEdit(a)}
                      style={{ aspectRatio: '1/1', background: '#0d0d14' }}
                      className="group cursor-pointer transition-transform hover:scale-[1.02]">
                      {a.imagenFile ? (
                        <img src={`/api/assets/image?file=${a.imagenFile}`} alt={a.alias}
                          className="absolute inset-0 w-full h-full object-cover" />
                      ) : a.imagenFileExterno ? (
                        <img src={`/api/assets/image-externo?id=${a.id}`} alt={a.alias}
                          className="absolute inset-0 w-full h-full object-cover" />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-5xl"
                          style={{ background: 'rgba(43,122,255,0.07)' }}>
                          {TIPO_EMOJI[a.tipo]}
                        </div>
                      )}
                      <div className="absolute inset-0 z-10"
                        style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.35) 50%, transparent 100%)' }} />
                      <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                        <button onClick={e => { e.stopPropagation(); handleDelete(a.id) }} disabled={deleting === a.id}
                          className="p-1.5 rounded-lg backdrop-blur-sm disabled:opacity-40"
                          style={{ background: 'rgba(0,0,0,0.7)', color: '#f87171' }}>
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="absolute bottom-0 left-0 right-0 p-3 z-20">
                        <p className="font-bold text-sm leading-tight truncate" style={{ color: '#fff' }}>{a.alias}</p>
                        <p className="text-xs font-mono mt-0.5" style={{ color: AC }}>@{a.nombre}</p>
                        {a.tipo === 'personaje' && (a.edad || a.genero || a.etnia || a.nivelEconomico || (a.rol && a.rol !== 'neutral') || a.estiloArte) && (
                          <p className="text-[10px] mt-1 truncate" style={{ color: 'rgba(255,255,255,0.55)' }}>
                            {[a.edad, a.genero, a.etnia, a.nivelEconomico, a.rol !== 'neutral' ? a.rol : undefined, a.estiloArte].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    </GlowCard>
                  ))}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
