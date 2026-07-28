import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readEstilosMiniaturas } from '@/lib/storage'
import { generateMiniaturaConcepts, getTextGen } from '@/lib/gemini'
import { DEFAULT_PROMPT_MINIATURAS } from '@/lib/defaults'
import { logCost, calcTextCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import { MINIATURAS_BUILTIN } from '@/lib/estilos-miniaturas'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, estiloMiniaturasId } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project || !project.paso1) return NextResponse.json({ error: 'Project or paso1 not found' }, { status: 404 })

    // Resolve style prompt
    let promptMiniaturas = config.promptMiniaturas || DEFAULT_PROMPT_MINIATURAS
    const selectedId = estiloMiniaturasId ?? project.estiloMiniaturas
    if (selectedId) {
      const userEstilos = readEstilosMiniaturas(user.id)
      const override = userEstilos.find(e => e.id === selectedId)
      if (override) {
        promptMiniaturas = override.prompt
      } else {
        const builtin = MINIATURAS_BUILTIN.find(e => e.id === selectedId)
        if (builtin) promptMiniaturas = builtin.prompt
      }
      project.estiloMiniaturas = selectedId
    }

    const { concepts, usage } = await generateMiniaturaConcepts(tg, project.idea, promptMiniaturas)

    logCost(user.id, proyectoId, {
      type: 'text', description: 'Generar conceptos de miniaturas', model: tg.model,
      inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
      costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
    })

    project.paso1.conceptosMiniaturas = concepts
    writeProject(user.id, project)
    return NextResponse.json(concepts)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
