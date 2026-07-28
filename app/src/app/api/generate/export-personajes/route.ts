import { NextResponse } from 'next/server'
import { readProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

// One .txt, one paragraph per personaje: "Nombre. Descripción completa" — same paragraph-per-
// item convention as the other prompt exports (blank line between entries), just without
// numbering since these aren't tied to a plano/fragmento order.
export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const url = new URL(req.url)
  const proyectoId = url.searchParams.get('proyectoId')
  if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

  const project = readProject(user.id, proyectoId)
  if (!project) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

  const personajes = project.paso1?.personajes ?? []
  const paragraphs = personajes
    .filter(p => p.nombre?.trim() && p.prompt?.trim())
    .map(p => `${p.nombre.trim()}. ${p.prompt.trim().replace(/\s*\n+\s*/g, ' ')}`)

  if (!paragraphs.length) {
    return NextResponse.json({ error: 'No hay personajes con prompt para exportar' }, { status: 404 })
  }

  const content = paragraphs.join('\n\n')
  const nombre = project.nombre?.replace(/[^a-z0-9_\- ]/gi, '') ?? 'proyecto'
  return new NextResponse(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nombre}_personajes.txt"`,
    },
  })
}
