import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { getTextGen, generateVideoPromptsFromShots } from '@/lib/gemini'
import { logCost, calcTextCost } from '@/lib/costs'
import { getEstilo } from '@/lib/estilos'
import { readEstilosVisuales } from '@/lib/storage'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project?.paso2?.imagenesVisuales?.length) {
      return NextResponse.json({ error: 'Generate visual script first' }, { status: 400 })
    }

    const estilo = getEstilo(project.estiloVisual ?? 'realista', readEstilosVisuales(user.id))
    const transcriptSegments = project.paso3?.transcriptSegments

    const { videoPrompts, usage } = await generateVideoPromptsFromShots(
      tg,
      project.paso2.imagenesVisuales,
      transcriptSegments,
      project.aspectRatio,
      estilo.promptSuffix
    )

    logCost(user.id, proyectoId, {
      type: 'video-prompts', description: `Prompts de video (${videoPrompts.length} planos agrupados)`, model: tg.model,
      inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
      costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
    })

    project.paso2.videoPrompts = videoPrompts
    writeProject(user.id, project)
    return NextResponse.json({ videoPrompts })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
