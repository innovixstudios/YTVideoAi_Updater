import { NextResponse } from 'next/server'
import { readProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { sendPromptsToVeo } from '@/lib/veo-automation'
import { getVeosData } from '@/lib/shorts'

// Same numbered text the "Exportar prompts" button downloads, sent straight to the automation
// program instead of the user copy-pasting it by hand. The manual export button stays — this is
// an additional path, not a replacement (some users don't run the automation program at all).
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    // campo only applies to veoS/variable/continuidad (imagen+video pipeline) — those modes make
    // an image prompt (Nana Banana-style reference frame) AND a separate video prompt (animates
    // that frame), and each needs a different Veo Studio tab. Drama has no imagen/video split —
    // it always goes to the Characters tab regardless of what's sent here.
    const { proyectoId, campo } = await req.json() as { proyectoId: string; campo?: 'imagen' | 'video' }
    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    const veosData = getVeosData(project)
    const fragmentos = veosData?.fragmentos ?? []
    if (!fragmentos.length) return NextResponse.json({ error: 'No hay planos/fragmentos' }, { status: 400 })

    const isDrama = project.modo === 'drama'
    const usarVideo = isDrama || campo === 'video'
    const endpoint = isDrama ? 'generar/character' : usarVideo ? 'generar' : 'generar/image'
    const txt = [...fragmentos]
      .sort((a, b) => a.index - b.index)
      .map(f => `${f.index}. ${((usarVideo ? f.videoPrompt : f.imagenPrompt) ?? f.linea).replace(/\s*\n+\s*/g, ' ').trim()}`)
      .join('\n\n')

    await sendPromptsToVeo(txt, { endpoint })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
