import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser, hasFeature } from '@/lib/supabase/api-auth'
import { exportShort } from '@/lib/shorts'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  if (!hasFeature(user, 'video_export')) {
    return NextResponse.json({ error: 'Tu cuenta no tiene habilitada la exportación de video' }, { status: 403 })
  }
  try {
    const { proyectoId, candidatoId } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    const candidato = project.shortsCandidatos?.find(c => c.id === candidatoId)
    if (!candidato) return NextResponse.json({ error: 'Candidato no encontrado' }, { status: 404 })

    const nombreArchivo = await exportShort(user.id, project, candidato)
    candidato.exportado = true
    candidato.nombreArchivo = nombreArchivo
    writeProject(user.id, project)

    return NextResponse.json({ nombreArchivo })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
