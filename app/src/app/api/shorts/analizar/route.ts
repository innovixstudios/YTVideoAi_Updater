import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { generateShortCandidates } from '@/lib/shorts'

// Used both by the "Analizar" button (projects that predate the Shorts feature) and
// automatically right after the main video export finishes for new projects.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, count } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    const candidatos = await generateShortCandidates(project, user.id, count)
    project.shortsCandidatos = candidatos
    writeProject(user.id, project)

    return NextResponse.json({ candidatos })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
