import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, lineas } = await req.json()
    // lineas: [{ text: string, start: number, end: number }, ...] — the edited split/merged fragments
    const project = readProject(user.id, proyectoId)
    if (!project?.veoSVariable) return NextResponse.json({ error: 'No veoS data' }, { status: 400 })
    if (!Array.isArray(lineas) || !lineas.length) return NextResponse.json({ error: 'No lines provided' }, { status: 400 })

    // Splitting/merging invalidates any audio/prompts/video already generated for the affected
    // fragments (indices shift, text no longer matches) — reset everything downstream so the
    // user regenerates from a consistent state rather than keeping stale audio/video attached
    // to the wrong text.
    project.veoSVariable.fragmentos = lineas.map((l: { text: string; start: number; end: number }, i: number) => ({
      index: i + 1,
      linea: l.text,
      inicioSeg: Math.round(l.start * 10) / 10,
      finSeg: Math.round(l.end * 10) / 10,
      duracion: Math.round((l.end - l.start) * 10) / 10,
      wordCount: l.text.trim().split(/\s+/).filter(Boolean).length,
      audioGenerado: false,
      videoImportado: false,
    }))
    project.veoSVariable.totalFragmentos = project.veoSVariable.fragmentos.length
    project.veoSVariable.promptsGenerados = false
    writeProject(user.id, project)

    return NextResponse.json({ fragmentos: project.veoSVariable.fragmentos })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
