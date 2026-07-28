import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readEstilosVisuales, readAssets } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { generateVisualScriptBatch, getTextGen } from '@/lib/gemini'
import { getEstilo } from '@/lib/estilos'
import { logCost, calcTextCost } from '@/lib/costs'
import { resolveMentions, buildAssetContext, matchAssetsByName } from '@/lib/assets'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, imagenIndex, imagenIndexes, estiloId } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project?.paso1 || !project?.paso2) return NextResponse.json({ error: 'Project not ready' }, { status: 404 })

    const scenes = project.paso2.sceneBreakdown ?? []
    const estilo = getEstilo(estiloId ?? project.estiloVisual ?? 'realista', readEstilosVisuales(user.id))
    const model = tg.model

    // Support batch: imagenIndexes (array) or single imagenIndex
    const indexes: number[] = imagenIndexes ?? (imagenIndex != null ? [imagenIndex] : [])
    if (!indexes.length) return NextResponse.json({ error: 'No indexes provided' }, { status: 400 })

    // Inject @mention assets so their @tag appears in the re-generated prompts
    const allAssets = readAssets(user.id)
    const mentionedAssets = resolveMentions(project.paso1.guion + ' ' + (project.idea ?? ''), allAssets)
    // "Mantener los mismos personajes" — also bring in whatever matched by name (see
    // reconcileLibraryAssets), not just literal "@nombre" text in the guion/idea.
    const libraryMatches = project.usarLibreriaAssets ? [
      ...matchAssetsByName(project.paso1.personajes ?? [], allAssets, 'personaje'),
      ...matchAssetsByName(project.paso1.locaciones ?? [], allAssets, 'locacion'),
      ...matchAssetsByName(project.paso1.props ?? [], allAssets, 'objeto'),
    ] : []
    const mergedAssets = [...mentionedAssets, ...libraryMatches.filter(a => !mentionedAssets.some(m => m.id === a.id))]
    const assetContext = buildAssetContext(mergedAssets)

    let totalInput = 0, totalOutput = 0

    for (const idx of indexes) {
      if (!scenes[idx]) continue
      const { imagenes, usage } = await generateVisualScriptBatch(
        tg, scenes,
        project.paso1.personajes,
        project.paso2.duracionPorImagen,
        project.paso2.totalShots,
        project.idioma, project.aspectRatio,
        idx, 1,
        estilo.promptSuffix,
        assetContext
      )
      if (imagenes[0]) {
        project.paso2.imagenesVisuales[idx] = {
          ...project.paso2.imagenesVisuales[idx],
          ...imagenes[0],
          imagenGenerada: false,
          nombreArchivo: undefined,
        }
      }
      totalInput += usage.inputTokens
      totalOutput += usage.outputTokens
    }

    logCost(user.id, proyectoId, {
      type: 'text', description: `Re-prompt ${indexes.length} planos → ${estilo.label}`, model,
      inputTokens: totalInput, outputTokens: totalOutput,
      costUSD: calcTextCost(model, totalInput, totalOutput),
    })

    if (estiloId) project.estiloVisual = estiloId
    writeProject(user.id, project)

    return NextResponse.json({ updated: indexes.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
