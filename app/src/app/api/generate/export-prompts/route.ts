import { NextResponse } from 'next/server'
import { readProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

// One numbered .txt with the prompts for whichever pipeline the project used — classic
// (paso2.imagenesVisuales + paso2.videoPrompts) or VEO S (veoS.fragmentos). `campo` restricts
// it to just 'imagen' or just 'video'; omitted, it exports both in one file.
export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const url = new URL(req.url)
  const proyectoId = url.searchParams.get('proyectoId')
  if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })
  const campo = url.searchParams.get('campo') // 'imagen' | 'video' | null (both)

  const project = readProject(user.id, proyectoId)
  if (!project) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

  let imagenPrompts: string[] = []
  let videoPrompts: string[] = []

  if (project.veoS?.fragmentos?.length) {
    const frags = [...project.veoS.fragmentos].sort((a, b) => a.index - b.index)
    imagenPrompts = frags.map(f => f.imagenPrompt ?? '')
    videoPrompts = frags.map(f => f.videoPrompt ?? '')
  } else if (project.paso2?.imagenesVisuales?.length) {
    const shots = [...project.paso2.imagenesVisuales].sort((a, b) => a.index - b.index)
    imagenPrompts = shots.map(s => s.prompt ?? '')
    videoPrompts = (project.paso2.videoPrompts ?? []).map(vp => vp.prompt ?? '')
  }

  if (!imagenPrompts.length && !videoPrompts.length) {
    return NextResponse.json({ error: 'No hay prompts para exportar' }, { status: 404 })
  }

  const section = (title: string, prompts: string[]) => {
    const numbered = prompts
      .map((p, i) => p.trim() ? `${i + 1}. ${p.trim()}` : null)
      .filter((line): line is string => line !== null)
    if (!numbered.length) return ''
    return `=== ${title} ===\n\n${numbered.join('\n\n')}\n`
  }

  const content = [
    campo === 'video' ? '' : section('PROMPTS DE IMAGEN', imagenPrompts),
    campo === 'imagen' ? '' : section('PROMPTS DE VIDEO', videoPrompts),
  ].filter(Boolean).join('\n\n')

  if (!content) {
    return NextResponse.json({ error: 'No hay prompts para exportar' }, { status: 404 })
  }

  const nombre = project.nombre?.replace(/[^a-z0-9_\- ]/gi, '') ?? 'prompts'
  const suffix = campo === 'imagen' ? '_prompts_imagen' : campo === 'video' ? '_prompts_video' : '_prompts'
  return new NextResponse(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nombre}${suffix}.txt"`,
    },
  })
}
