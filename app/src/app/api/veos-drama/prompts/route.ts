import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readEstilosVisuales } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { generateDramaScenePrompts, getTextGen } from '@/lib/gemini'
import { logCost, calcTextCost } from '@/lib/costs'
import { getEstilo } from '@/lib/estilos'

// Paginated by SCENE (not by fragment batch, like the other VEO S-family modes) — one model
// call locks that scene's "look" once and writes every one of its beats' prompts together, so
// the client loops scene-by-scene to show real progress instead of one big all-or-nothing call.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, sceneIdx = 0 }: { proyectoId: string; sceneIdx?: number } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project?.drama?.fragmentos?.length) return NextResponse.json({ error: 'No fragments found — run fragmentación first' }, { status: 400 })

    const fragmentos = project.drama.fragmentos
    const escenas = Array.from(new Set(fragmentos.map(f => f.escena ?? '')))
    if (sceneIdx >= escenas.length) return NextResponse.json({ error: 'No matching scene' }, { status: 400 })

    const escena = escenas[sceneIdx]
    const beats = fragmentos.filter(f => (f.escena ?? '') === escena)

    const estilo = getEstilo(project.estiloVisual ?? 'realista', readEstilosVisuales(user.id))
    const { prompts, usage } = await generateDramaScenePrompts(
      tg, escena,
      beats.map(b => ({ tipoBeat: b.tipoBeat ?? 'accion', personajeHabla: b.personajeHabla, linea: b.linea })),
      project.paso1?.personajes ?? [], project.paso1?.locaciones ?? [],
      project.idioma, estilo.promptSuffix, project.aspectRatio, project.paso1?.contexto
    )

    beats.forEach((frag, i) => { frag.videoPrompt = prompts[i] })
    project.drama.promptsGenerados = project.drama.fragmentos.every(f => !!f.videoPrompt)
    writeProject(user.id, project)

    logCost(user.id, proyectoId, {
      type: 'text', description: `Drama prompts (escena ${sceneIdx + 1}/${escenas.length})`, model: tg.model,
      inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
      costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
    })

    const nextIdx = sceneIdx + 1
    return NextResponse.json({
      fragmentos: project.drama.fragmentos,
      done: nextIdx >= escenas.length,
      nextIdx,
      total: escenas.length,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
