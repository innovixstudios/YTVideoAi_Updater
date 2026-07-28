import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readEstilosVisuales, readAssets } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { generateVeoSPromptsBatch, getTextGen, VeoSPromptCampo } from '@/lib/gemini'
import { logCost, calcTextCost } from '@/lib/costs'
import { getEstilo } from '@/lib/estilos'
import { resolveMentions, buildAssetContext, matchAssetsByName } from '@/lib/assets'
import type { Locacion } from '@/types'

const BATCH_SIZE = 8

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, campo, startIdx = 0, fragmentIndex }:
      { proyectoId: string; campo: VeoSPromptCampo; startIdx?: number; fragmentIndex?: number } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project?.veoSVariable?.fragmentos?.length) return NextResponse.json({ error: 'No fragments found — run fragmentación first' }, { status: 400 })

    const estilo = getEstilo(project.estiloVisual ?? 'realista', readEstilosVisuales(user.id))
    const allFragmentShots = project.veoSVariable.fragmentos.map(f => ({
      index: f.index, linea: f.linea, inicioSeg: f.inicioSeg, finSeg: f.finSeg, duracion: f.duracion, wordCount: f.wordCount,
      imagenPrompt: f.imagenPrompt,
    }))
    // Single-fragment regeneration (for testing/iterating one at a time) bypasses the batch/pagination flow entirely.
    const batchShots = fragmentIndex !== undefined
      ? allFragmentShots.filter(f => f.index === fragmentIndex)
      : allFragmentShots.slice(startIdx, startIdx + BATCH_SIZE)
    if (!batchShots.length) return NextResponse.json({ error: 'No matching fragment(s)' }, { status: 400 })

    const allAssets = readAssets(user.id)
    const mentionedAssets = resolveMentions(project.paso1?.guion ?? '', allAssets)
    // "Mantener los mismos personajes" — also bring in whatever the library-reuse step matched
    // by name (see reconcileLibraryAssets), even when the guion text itself never says "@nombre"
    // literally (it's spoken narration, not meant to contain @tags).
    const libraryMatches = project.usarLibreriaAssets ? [
      ...matchAssetsByName(project.paso1?.personajes ?? [], allAssets, 'personaje'),
      ...matchAssetsByName(project.paso1?.locaciones ?? [], allAssets, 'locacion'),
      ...matchAssetsByName(project.paso1?.props ?? [], allAssets, 'objeto'),
    ] : []
    const mergedAssets = [...mentionedAssets, ...libraryMatches.filter(a => !mentionedAssets.some(m => m.id === a.id))]
    const assetContext = buildAssetContext(mergedAssets)

    // Carry forward the last-detected location across batches for continuity (same approach as
    // the classic pausas pipeline) — recompute it from everything before this batch.
    const locaciones: Locacion[] = project.paso1?.locaciones ?? []
    const beforeIdx = fragmentIndex !== undefined ? batchShots[0].index - 1 : startIdx
    let lastLocacion: Locacion | undefined
    if (locaciones.length && beforeIdx > 0) {
      for (const f of project.veoSVariable.fragmentos.slice(0, beforeIdx)) {
        const lower = f.linea.toLowerCase()
        const hit = locaciones.find(loc => lower.includes(loc.nombre.toLowerCase()))
        if (hit) lastLocacion = hit
      }
    }
    // Continuity anchor: the immediately preceding fragment's own generated image prompt
    const lastPrompt = beforeIdx > 0 ? project.veoSVariable.fragmentos.find(f => f.index === beforeIdx)?.imagenPrompt : undefined

    const { prompts, usage } = await generateVeoSPromptsBatch(
      tg, batchShots, project.paso1?.personajes ?? [], project.idioma, project.aspectRatio,
      campo, estilo.promptSuffix, assetContext, locaciones, lastLocacion, lastPrompt, project.paso1?.contexto
    )

    const byIndex = new Map(prompts.map(p => [p.index, p]))
    for (const frag of project.veoSVariable.fragmentos) {
      const p = byIndex.get(frag.index)
      if (!p) continue
      if (p.imagenPrompt !== undefined) frag.imagenPrompt = p.imagenPrompt
      if (p.videoPrompt !== undefined) frag.videoPrompt = p.videoPrompt
    }
    project.veoSVariable.promptsGenerados = project.veoSVariable.fragmentos.every(f => !!f.imagenPrompt && !!f.videoPrompt)
    writeProject(user.id, project)

    logCost(user.id, proyectoId, {
      type: 'text',
      description: fragmentIndex !== undefined
        ? `VEO S prompts ${campo} (fragmento ${fragmentIndex})`
        : `VEO S prompts ${campo} (fragmentos ${startIdx + 1}-${startIdx + batchShots.length})`,
      model: tg.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
    })

    const nextIdx = startIdx + BATCH_SIZE
    return NextResponse.json({
      fragmentos: project.veoSVariable.fragmentos,
      done: fragmentIndex !== undefined ? true : nextIdx >= allFragmentShots.length,
      nextIdx,
      total: allFragmentShots.length,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
