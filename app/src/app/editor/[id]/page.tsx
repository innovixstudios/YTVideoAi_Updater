'use client'
import { useEffect, useState, use } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Proyecto } from '@/types'
import { ArrowLeft } from 'lucide-react'
import Paso4View from '@/app/proyecto/[id]/Paso4View'
import CostWidget from '@/components/CostWidget'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'

export default function EditorProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [proyecto, setProyecto] = useState<Proyecto | null>(null)
  const [loading, setLoading] = useState(true)
  const [costRefresh, setCostRefresh] = useState(0)

  useEffect(() => {
    fetch(`/api/projects/${id}`)
      .then(r => { if (!r.ok) throw new Error('not found'); return r.json() })
      .then((data: Proyecto) => setProyecto(data))
      .catch(() => router.push('/editor'))
      .finally(() => setLoading(false))
  }, [id, router])

  function onUpdate(updated: Proyecto) {
    setProyecto(updated)
    setCostRefresh(r => r + 1)
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <div className="space-y-4 w-full max-w-3xl px-6">
        <div className="h-8 w-64 rounded-xl animate-pulse" style={{ background: 'rgba(240,244,255,0.06)' }} />
        <div className="h-64 rounded-2xl animate-pulse" style={{ background: 'rgba(240,244,255,0.04)' }} />
      </div>
    </div>
  )
  if (!proyecto) return null

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="w-full px-6 py-8 space-y-6" style={{ maxWidth: '98vw', marginLeft: 'auto', marginRight: 'auto' }}>

        {/* Header */}
        <div className="flex items-center gap-4">
          <Link href="/editor"
            className="flex items-center gap-1.5 text-sm shrink-0 transition-opacity opacity-40 hover:opacity-100"
            style={{ color: TXT }}>
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="font-black text-2xl tracking-tighter truncate" style={{ lineHeight: 1 }}>{proyecto.nombre}</h1>
            <p className="text-xs mt-0.5" style={{ color: MUTED }}>
              Editando timeline · sincronizado con el proyecto ·{' '}
              <Link href={`/proyecto/${proyecto.id}`} className="underline" style={{ color: AC }}>abrir proyecto</Link>
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono shrink-0" style={{ color: 'rgba(240,244,255,0.25)' }}>
            <span>{proyecto.duracionSegundos}s</span><span>·</span><span>{proyecto.aspectRatio}</span>
          </div>
        </div>

        <div className="h-px w-full" style={{ background: 'rgba(240,244,255,0.07)' }} />

        <Paso4View proyecto={proyecto} onUpdate={onUpdate} />
      </div>

      <CostWidget proyectoId={id} refreshTrigger={costRefresh} />
    </div>
  )
}
