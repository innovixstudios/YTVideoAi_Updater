'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useLang } from '@/context/LangContext'
import { Proyecto, Lote } from '@/types'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Plus, Trash2, Clock, Film, ChevronRight, ChevronLeft, Video, Image as ImageIcon, FileText, Sparkles, CheckCircle2, HardDrive, Folder } from 'lucide-react'
import { toast } from 'sonner'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'

const STEP_LABELS: Record<string, string> = {
  paso1: 'Guión', paso2: 'Imágenes', paso3: 'Audio', pasoT: 'Transcripción', paso4: 'Video', completado: 'Completo'
}
const STEP_ORDER = ['paso1', 'paso2', 'pasoT', 'paso3', 'paso4', 'completado']
const STEP_COUNT = 5

function getProgress(status: string): number {
  const idx = STEP_ORDER.indexOf(status)
  return idx < 0 ? 0 : Math.round((idx / STEP_COUNT) * 100)
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

const THUMB_GRADIENTS = [
  'linear-gradient(135deg,#1e3a5f 0%,#0f172a 100%)',
  'linear-gradient(135deg,#7c2d12 0%,#431407 100%)',
  'linear-gradient(135deg,#052e16 0%,#14532d 100%)',
  'linear-gradient(135deg,#3b0764 0%,#2e1065 100%)',
  'linear-gradient(135deg,#0c4a6e 0%,#0369a1 100%)',
  'linear-gradient(135deg,#78350f 0%,#92400e 100%)',
  'linear-gradient(135deg,#1a1a2e 0%,#0f3460 100%)',
  'linear-gradient(135deg,#134e4a 0%,#0f766e 100%)',
]

function thumbGrad(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % THUMB_GRADIENTS.length
  return THUMB_GRADIENTS[h]
}

const STATUS_ICON: Record<string, React.ReactNode> = {
  paso1: <FileText className="w-3 h-3" />,
  paso2: <ImageIcon className="w-3 h-3" />,
  paso3: <Film className="w-3 h-3" />,
  pasoT: <Film className="w-3 h-3" />,
  paso4: <Video className="w-3 h-3" />,
  completado: <CheckCircle2 className="w-3 h-3" />,
}

// Cover priority: paso2's first generated image (Clásico) → an auto-extracted video frame
// (VEO S/Variable/Continuidad/Drama, which have no paso2 images at all) → gradient placeholder.
// `broken` tracks which tier already 404'd for a given project so onError falls through instead
// of retrying the same dead URL forever.
function getCoverInfo(p: Proyecto, broken: Set<string>): { url: string; key: string } | null {
  const primeraImagen = p.paso2?.imagenesVisuales
    ?.filter(i => i.imagenGenerada && i.nombreArchivo)
    .sort((a, b) => a.index - b.index)[0]
  if (primeraImagen && !broken.has(`img-${p.id}`)) {
    return { url: `/api/files/image?proyectoId=${p.id}&filename=${primeraImagen.nombreArchivo}`, key: `img-${p.id}` }
  }
  if (p.paso4?.videoGenerado && !broken.has(`cover-${p.id}`)) {
    return { url: `/api/files/cover?proyectoId=${p.id}`, key: `cover-${p.id}` }
  }
  return null
}

export default function DashboardPage() {
  const { t } = useLang()
  const [projects, setProjects] = useState<Proyecto[]>([])
  const [lotes, setLotes] = useState<Lote[]>([])
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [deleteLoteId, setDeleteLoteId] = useState<string | null>(null)
  const [selectedLoteId, setSelectedLoteId] = useState<string | null>(null)
  const [brokenCovers, setBrokenCovers] = useState<Set<string>>(new Set())

  useEffect(() => { fetchProjects() }, [])

  async function fetchProjects() {
    setLoading(true)
    const [projRes, lotesRes] = await Promise.all([
      fetch('/api/projects'),
      fetch('/api/masivo/lotes').catch(() => null),
    ])
    const data = await projRes.json()
    setProjects(Array.isArray(data) ? data : [])
    if (lotesRes?.ok) {
      const lotesData = await lotesRes.json()
      setLotes(Array.isArray(lotesData) ? lotesData : [])
    }
    setLoading(false)
  }

  async function handleDelete() {
    if (!deleteId) return
    await fetch(`/api/projects/${deleteId}`, { method: 'DELETE' })
    setDeleteId(null)
    toast.success(t('proyectoEliminado'))
    fetchProjects()
  }

  async function handleDeleteLote() {
    if (!deleteLoteId) return
    await fetch(`/api/masivo/lote/${deleteLoteId}`, { method: 'DELETE' })
    setDeleteLoteId(null)
    if (selectedLoteId === deleteLoteId) setSelectedLoteId(null)
    toast.success('Carpeta y sus proyectos eliminados')
    fetchProjects()
  }

  // Projects with a loteId that no longer resolves to a lote (shouldn't normally happen, since
  // deleting a lote cascades to its projects) are treated as loose rather than silently hidden.
  const loteById = useMemo(() => new Map(lotes.map(l => [l.id, l])), [lotes])
  const projectsByLote = useMemo(() => {
    const map = new Map<string, Proyecto[]>()
    for (const p of projects) {
      if (p.loteId && loteById.has(p.loteId)) {
        if (!map.has(p.loteId)) map.set(p.loteId, [])
        map.get(p.loteId)!.push(p)
      }
    }
    return map
  }, [projects, loteById])
  const looseProjects = useMemo(
    () => projects.filter(p => !(p.loteId && loteById.has(p.loteId))),
    [projects, loteById]
  )
  const foldersWithProjects = lotes.filter(l => (projectsByLote.get(l.id) ?? []).length > 0)

  const selectedLote = selectedLoteId ? loteById.get(selectedLoteId) ?? null : null
  const visibleProjects = selectedLote ? (projectsByLote.get(selectedLote.id) ?? []) : looseProjects

  const total = projects.length
  const completed = projects.filter(p => p.status === 'completado').length
  const thisWeek = projects.filter(p => (Date.now() - new Date(p.actualizadoEn).getTime()) < 7 * 864e5).length

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>

      {/* Grain */}
      <svg className="pointer-events-none fixed inset-0 z-0 w-full h-full" style={{ opacity: 0.035, mixBlendMode: 'overlay' }} xmlns="http://www.w3.org/2000/svg">
        <filter id="dgrain"><feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="4" stitchTiles="stitch" /></filter>
        <rect width="100%" height="100%" filter="url(#dgrain)" />
      </svg>

      <div className="relative z-10 max-w-7xl mx-auto px-6 py-10 space-y-10">

        {/* ── Header ── */}
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs font-mono tracking-[0.2em] uppercase mb-2" style={{ color: AC }}>— Dashboard —</p>
            {selectedLote ? (
              <button onClick={() => setSelectedLoteId(null)}
                className="flex items-center gap-2 hover:opacity-80 transition-opacity">
                <ChevronLeft className="w-6 h-6" style={{ color: TXT }} />
                <h1 className="font-black text-4xl tracking-tighter" style={{ lineHeight: 0.9 }}>{selectedLote.nombre}</h1>
              </button>
            ) : (
              <h1 className="font-black text-4xl tracking-tighter" style={{ lineHeight: 0.9 }}>Mis proyectos</h1>
            )}
          </div>
          <Link href="/proyecto/nuevo"
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all hover:opacity-90 active:scale-95"
            style={{ background: AC, color: '#fff', boxShadow: '0 0 24px rgba(43,122,255,0.3)' }}>
            <Plus className="w-4 h-4" />
            Nuevo proyecto
          </Link>
        </div>

        {/* ── Stats ── */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: 'Total', value: total, icon: <Film className="w-4 h-4" /> },
            { label: 'Completados', value: completed, icon: <CheckCircle2 className="w-4 h-4" /> },
            { label: 'Esta semana', value: thisWeek, icon: <Sparkles className="w-4 h-4" /> },
          ].map((s, i) => (
            <div key={i} className="rounded-xl border p-5 flex items-center justify-between"
              style={{ background: 'rgba(240,244,255,0.02)', borderColor: 'rgba(240,244,255,0.07)' }}>
              <div>
                <p className="text-xs font-mono mb-2 uppercase tracking-wider" style={{ color: MUTED }}>{s.label}</p>
                <p className="font-black text-5xl tracking-tighter" style={{ color: TXT, lineHeight: 1 }}>{s.value}</p>
              </div>
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(43,122,255,0.1)', color: AC }}>
                {s.icon}
              </div>
            </div>
          ))}
        </div>

        {/* ── Divider ── */}
        <div className="flex items-center gap-4">
          <div className="flex-1 h-px" style={{ background: 'rgba(240,244,255,0.06)' }} />
          <span className="text-xs font-mono" style={{ color: 'rgba(240,244,255,0.2)' }}>
            {selectedLote
              ? `${visibleProjects.length} proyecto${visibleProjects.length !== 1 ? 's' : ''} en esta carpeta`
              : `${total} proyecto${total !== 1 ? 's' : ''}`}
          </span>
          <div className="flex-1 h-px" style={{ background: 'rgba(240,244,255,0.06)' }} />
        </div>

        {/* ── Projects grid ── */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="rounded-xl overflow-hidden border animate-pulse" style={{ background: 'rgba(240,244,255,0.02)', borderColor: 'rgba(240,244,255,0.06)' }}>
                <div className="h-32" style={{ background: 'rgba(240,244,255,0.04)' }} />
                <div className="p-4 space-y-3">
                  <div className="h-4 rounded" style={{ background: 'rgba(240,244,255,0.06)', width: '70%' }} />
                  <div className="h-3 rounded" style={{ background: 'rgba(240,244,255,0.04)', width: '90%' }} />
                  <div className="h-1.5 rounded-full" style={{ background: 'rgba(240,244,255,0.04)' }} />
                </div>
              </div>
            ))}
          </div>
        ) : total === 0 ? (
          <div className="flex flex-col items-center justify-center py-32 text-center">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-6" style={{ background: 'rgba(43,122,255,0.1)', color: AC }}>
              <Film className="w-8 h-8" />
            </div>
            <h2 className="font-black text-2xl tracking-tight mb-2" style={{ color: TXT }}>Sin proyectos aún</h2>
            <p className="text-sm mb-8" style={{ color: MUTED }}>Crea tu primer video con IA</p>
            <Link href="/proyecto/nuevo"
              className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold text-sm"
              style={{ background: AC, color: '#fff' }}>
              <Plus className="w-4 h-4" /> Nuevo proyecto
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Bulk-folder cards — only on the root view, never inside a selected folder */}
            {!selectedLote && foldersWithProjects.map(lote => {
              const count = (projectsByLote.get(lote.id) ?? []).length
              return (
                <div key={`lote-${lote.id}`}
                  className="group rounded-xl border overflow-hidden transition-all hover:-translate-y-0.5 cursor-pointer"
                  style={{ background: 'rgba(43,122,255,0.04)', borderColor: 'rgba(43,122,255,0.25)' }}
                  onClick={() => setSelectedLoteId(lote.id)}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = AC)}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(43,122,255,0.25)')}>
                  <div className="relative h-32 flex items-center justify-center" style={{ background: 'linear-gradient(135deg,#0c2a4a 0%,#0a0a10 100%)' }}>
                    <Folder className="w-12 h-12" style={{ color: AC }} strokeWidth={1.5} />
                    <button onClick={e => { e.preventDefault(); e.stopPropagation(); setDeleteLoteId(lote.id) }}
                      className="absolute top-2 left-2 w-6 h-6 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10"
                      style={{ background: 'rgba(0,0,0,0.6)', color: 'rgba(239,68,68,0.8)' }}>
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="p-4 space-y-2">
                    <h3 className="font-bold text-sm leading-snug line-clamp-1" style={{ color: TXT }}>{lote.nombre}</h3>
                    <p className="text-xs" style={{ color: MUTED }}>{count} video{count !== 1 ? 's' : ''} · Modo Masivo</p>
                    <div className="flex items-center justify-end pt-1">
                      <span className="flex items-center gap-1 text-xs font-semibold" style={{ color: AC }}>
                        Ver carpeta <ChevronRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}

            {visibleProjects.map((p, idx) => {
              const progress = getProgress(p.status)
              const done = p.status === 'completado'
              return (
                <div key={p.id} className="group rounded-xl border overflow-hidden transition-all hover:-translate-y-0.5"
                  style={{ background: 'rgba(240,244,255,0.02)', borderColor: 'rgba(240,244,255,0.07)' }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = 'rgba(43,122,255,0.35)')}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(240,244,255,0.07)')}>

                  {/* Thumbnail — clickable to open project */}
                  {(() => {
                    const cover = getCoverInfo(p, brokenCovers)
                    return (
                      <Link href={`/proyecto/${p.id}`} className="relative block h-32 overflow-hidden cursor-pointer" style={{ background: cover ? '#0a0a10' : thumbGrad(p.id) }}>
                        {cover ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={cover.url} alt={p.nombre} className="absolute inset-0 w-full h-full object-cover"
                            onError={() => setBrokenCovers(s => new Set(s).add(cover.key))} />
                        ) : (
                          <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(circle at 30% 40%, rgba(255,255,255,0.1) 0%, transparent 55%)' }} />
                        )}
                    {/* Badge top-right */}
                    <div className="absolute top-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono"
                      style={{ background: 'rgba(0,0,0,0.6)', color: done ? '#22c55e' : AC }}>
                      {STATUS_ICON[p.status]}
                      {STEP_LABELS[p.status] ?? p.status}
                    </div>
                    {/* Delete on hover */}
                    <button onClick={e => { e.preventDefault(); e.stopPropagation(); setDeleteId(p.id) }}
                      className="absolute top-2 left-2 w-6 h-6 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10"
                      style={{ background: 'rgba(0,0,0,0.6)', color: 'rgba(239,68,68,0.8)' }}>
                      <Trash2 className="w-3 h-3" />
                    </button>
                    {/* Progress bar at bottom of thumb */}
                    <div className="absolute bottom-0 left-0 right-0 h-0.5" style={{ background: 'rgba(0,0,0,0.4)' }}>
                      <div className="h-full transition-all" style={{ width: `${progress}%`, background: done ? '#22c55e' : AC }} />
                    </div>
                      </Link>
                    )
                  })()}

                  {/* Card body */}
                  <div className="p-4 space-y-2">
                    <h3 className="font-bold text-sm leading-snug line-clamp-1" style={{ color: TXT }}>{p.nombre}</h3>
                    <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: MUTED }}>{p.idea}</p>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-3 text-xs" style={{ color: 'rgba(240,244,255,0.25)' }}>
                        <span className="font-mono">{progress}%</span>
                        {p.duracionSegundos > 0 && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />{p.duracionSegundos}s
                          </span>
                        )}
                        <span className="flex items-center gap-1" title="Peso en disco">
                          <HardDrive className="w-3 h-3" />{formatBytes(p.storageBytes)}
                        </span>
                      </div>
                      <Link href={`/proyecto/${p.id}`}
                        className="flex items-center gap-1 text-xs font-semibold transition-all hover:gap-2"
                        style={{ color: AC }}>
                        Abrir <ChevronRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })}

            {/* New project card */}
            <Link href="/proyecto/nuevo"
              className="rounded-xl border border-dashed flex flex-col items-center justify-center gap-3 transition-all hover:-translate-y-0.5 min-h-[200px]"
              style={{ borderColor: 'rgba(43,122,255,0.2)', color: 'rgba(43,122,255,0.5)' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(43,122,255,0.5)'; e.currentTarget.style.color = AC }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(43,122,255,0.2)'; e.currentTarget.style.color = 'rgba(43,122,255,0.5)' }}>
              <div className="w-10 h-10 rounded-xl border-2 border-current flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold">Nuevo proyecto</span>
            </Link>
          </div>
        )}
      </div>

      {/* ── Delete dialog ── */}
      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent style={{ background: '#0f0f18', borderColor: 'rgba(240,244,255,0.08)', color: TXT }}>
          <DialogHeader>
            <DialogTitle style={{ color: TXT }}>Eliminar proyecto</DialogTitle>
          </DialogHeader>
          <p className="text-sm" style={{ color: MUTED }}>Esta acción no se puede deshacer. ¿Continuar?</p>
          <DialogFooter className="gap-2">
            <button onClick={() => setDeleteId(null)}
              className="px-4 py-2 rounded-lg text-sm border transition-all"
              style={{ borderColor: 'rgba(240,244,255,0.1)', color: MUTED }}>
              Cancelar
            </button>
            <button onClick={handleDelete}
              className="px-4 py-2 rounded-lg text-sm font-bold transition-all"
              style={{ background: '#ef4444', color: '#fff' }}>
              Eliminar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete folder (lote) dialog ── */}
      <Dialog open={!!deleteLoteId} onOpenChange={() => setDeleteLoteId(null)}>
        <DialogContent style={{ background: '#0f0f18', borderColor: 'rgba(240,244,255,0.08)', color: TXT }}>
          <DialogHeader>
            <DialogTitle style={{ color: TXT }}>Eliminar carpeta</DialogTitle>
          </DialogHeader>
          <p className="text-sm" style={{ color: MUTED }}>
            Esto borra la carpeta Y TODOS los proyectos que tiene adentro
            ({(projectsByLote.get(deleteLoteId ?? '') ?? []).length} video{(projectsByLote.get(deleteLoteId ?? '') ?? []).length !== 1 ? 's' : ''}).
            Esta acción no se puede deshacer. ¿Continuar?
          </p>
          <DialogFooter className="gap-2">
            <button onClick={() => setDeleteLoteId(null)}
              className="px-4 py-2 rounded-lg text-sm border transition-all"
              style={{ borderColor: 'rgba(240,244,255,0.1)', color: MUTED }}>
              Cancelar
            </button>
            <button onClick={handleDeleteLote}
              className="px-4 py-2 rounded-lg text-sm font-bold transition-all"
              style={{ background: '#ef4444', color: '#fff' }}>
              Eliminar carpeta y proyectos
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
