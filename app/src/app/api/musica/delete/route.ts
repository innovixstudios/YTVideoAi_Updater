import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readProject, writeProject, deleteMusica } from '@/lib/storage'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, trackId } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

    const track = project.audioMix?.musica?.find(t => t.id === trackId)
    if (track) deleteMusica(user.id, proyectoId, track.nombreArchivo)

    project.audioMix = { ...project.audioMix, musica: (project.audioMix?.musica ?? []).filter(t => t.id !== trackId) }
    writeProject(user.id, project)

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
