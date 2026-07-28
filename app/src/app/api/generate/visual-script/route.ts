import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readEstilosVisuales, readAssets } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { extractSceneBreakdown, generateVisualScriptBatch, getTextGen } from '@/lib/gemini'
import { logCost, calcTextCost } from '@/lib/costs'
import { getEstilo } from '@/lib/estilos'
import { resolveMentions, buildAssetContext } from '@/lib/assets'

const BATCH_SIZE = 20

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, duracionPorImagen, startIdx = 0 } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project || !project.paso1) return NextResponse.json({ error: 'Project or paso1 not found' }, { status: 404 })

    const model = tg.model
    const totalShots = Math.ceil(project.duracionSegundos / duracionPorImagen)
    const estilo = getEstilo(project.estiloVisual ?? 'realista', readEstilosVisuales(user.id))

    // Inject @mention assets as extra characters
    const allAssets = readAssets(user.id)
    const guionText = project.paso1.guion + ' ' + (project.idea ?? '')
    const mentionedAssets = resolveMentions(guionText, allAssets)
    const assetInjection = buildAssetContext(mentionedAssets)
    let totalUsage = { inputTokens: 0, outputTokens: 0 }

    // Step 1: Extract scene breakdown (only on first batch or if not stored)
    let scenes: string[] = project.paso2?.sceneBreakdown ?? []
    if (startIdx === 0 || scenes.length === 0) {
      const { scenes: extracted, usage: u } = await extractSceneBreakdown(
        tg, project.paso1.guion, totalShots, duracionPorImagen
      )
      scenes = extracted
      totalUsage = { inputTokens: totalUsage.inputTokens + u.inputTokens, outputTokens: totalUsage.outputTokens + u.outputTokens }
      logCost(user.id, proyectoId, {
        type: 'text', description: 'Extraer desglose de escenas', model,
        inputTokens: u.inputTokens, outputTokens: u.outputTokens,
        costUSD: calcTextCost(model, u.inputTokens, u.outputTokens),
      })
    }

    // Continuity: last non-empty location used so far (a cutaway shot may have none), plus the
    // immediately preceding shot's actual generated prompt as a scene-continuation anchor.
    const previousImages = project.paso2?.imagenesVisuales ?? []
    const previousLocacion = startIdx > 0
      ? [...previousImages].reverse().find(i => i.index <= startIdx && i.locacionReferenciada)?.locacionReferenciada
      : undefined
    const previousPrompt = startIdx > 0
      ? previousImages.find(i => i.index === startIdx)?.prompt
      : undefined

    // Step 2: Generate this batch
    const { imagenes: newBatch, usage: u2 } = await generateVisualScriptBatch(
      tg, scenes,
      project.paso1.personajes, duracionPorImagen, totalShots,
      project.idioma, project.aspectRatio,
      startIdx, BATCH_SIZE,
      estilo.promptSuffix,
      assetInjection,
      project.paso1.locaciones ?? [],
      previousLocacion,
      previousPrompt
    )
    totalUsage = { inputTokens: totalUsage.inputTokens + u2.inputTokens, outputTokens: totalUsage.outputTokens + u2.outputTokens }

    logCost(user.id, proyectoId, {
      type: 'text', description: `Guión visual planos ${startIdx + 1}–${startIdx + newBatch.length}`, model,
      inputTokens: u2.inputTokens, outputTokens: u2.outputTokens,
      costUSD: calcTextCost(model, u2.inputTokens, u2.outputTokens),
    })

    // Step 3: Merge with existing
    const existingImages = startIdx === 0 ? [] : (project.paso2?.imagenesVisuales ?? [])
    const merged = [...existingImages.filter(i => i.index <= startIdx), ...newBatch]

    project.paso2 = {
      duracionPorImagen,
      imagenesVisuales: merged,
      totalShots,
      sceneBreakdown: scenes,
      videoPrompts: startIdx === 0 ? undefined : project.paso2?.videoPrompts,
    }
    project.status = 'paso2'
    writeProject(user.id, project)

    return NextResponse.json({
      newImages: newBatch,
      totalShots,
      generatedSoFar: merged.length,
      done: merged.length >= totalShots,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
