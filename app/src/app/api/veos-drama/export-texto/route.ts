import { NextResponse } from 'next/server'
import { readProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

// Numbered paragraph export — "N. <prompt completo>" per fragment, one flattened paragraph
// each (no internal line breaks), separated by a blank line — meant to be pasted one at a time
// into Veo 3.1. Different from the other VEO S-family modes' "#N\n<narration line>" export:
// Drama's number IS the whole prompt, not just a narration line to read aloud.
export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const url = new URL(req.url)
  const proyectoId = url.searchParams.get('proyectoId')
  if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

  const project = readProject(user.id, proyectoId)
  if (!project?.drama?.fragmentos?.length) return NextResponse.json({ error: 'No hay fragmentos' }, { status: 404 })

  const frags = [...project.drama.fragmentos].sort((a, b) => a.index - b.index)
  const text = frags
    .map(f => `${f.index}. ${(f.videoPrompt ?? f.linea).replace(/\s*\n+\s*/g, ' ').trim()}`)
    .join('\n\n')

  return new NextResponse(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="drama-prompts-${proyectoId}.txt"`,
    },
  })
}
