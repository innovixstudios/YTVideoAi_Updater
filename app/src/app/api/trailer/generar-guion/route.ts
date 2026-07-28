import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { generateTrailerScript } from '@/lib/trailer'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    const { guion, segmentIndices } = await generateTrailerScript(project, user.id)
    project.trailer = { ...project.trailer, guion, segmentIndices, audioGenerado: false, exportado: false }
    writeProject(user.id, project)

    return NextResponse.json({ guion, segmentIndices })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
