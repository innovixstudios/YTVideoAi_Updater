import { NextResponse } from 'next/server'
import { readProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

// Plain-text narration export, one block per fragment — meant to be pasted into an external
// TTS tool one fragment at a time, then the resulting audio files uploaded back via
// importar-audio (matched by the same fragment number).
export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const url = new URL(req.url)
  const proyectoId = url.searchParams.get('proyectoId')
  if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

  const project = readProject(user.id, proyectoId)
  if (!project?.veoSVariable?.fragmentos?.length) return NextResponse.json({ error: 'No hay fragmentos' }, { status: 404 })

  const frags = [...project.veoSVariable.fragmentos].sort((a, b) => a.index - b.index)
  const text = frags.map(f => `#${f.index}\n${f.linea}`).join('\n\n')

  return new NextResponse(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="narracion-${proyectoId}.txt"`,
    },
  })
}
