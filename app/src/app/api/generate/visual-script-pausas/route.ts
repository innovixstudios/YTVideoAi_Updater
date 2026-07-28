import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readEstilosVisuales, readAssets } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { generateVisualScriptByPauses, getTextGen, PauseShot } from '@/lib/gemini'
import { logCost, calcTextCost } from '@/lib/costs'
import { getEstilo } from '@/lib/estilos'
import { resolveMentions, buildAssetContext, matchAssetsByName } from '@/lib/assets'
import { TranscriptSegment } from '@/types'

function transcriptToPauseShots(segments: TranscriptSegment[]): PauseShot[] {
  return segments.map((seg, i) => ({
    index: i + 1,
    linea: seg.text,
    inicioSeg: seg.start,
    finSeg: seg.end,
    duracion: Math.round((seg.end - seg.start) * 10) / 10,
    wordCount: seg.text.split(/\s+/).filter(Boolean).length,
  }))
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project?.paso1?.guion) return NextResponse.json({ error: 'No script found' }, { status: 400 })

    const model = tg.model
    const estilo = getEstilo(project.estiloVisual ?? 'realista', readEstilosVisuales(user.id))

    // Use transcript segments if available (exact audio timing), else split by script pauses
    const transcriptSegments = project.paso3?.transcriptSegments
    const useTranscript = transcriptSegments && transcriptSegments.length > 0

    let shots: PauseShot[] | undefined
    if (useTranscript) {
      shots = transcriptToPauseShots(transcriptSegments)
    }

    // Inject @mention assets so their @tag appears in the generated prompts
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

    const { imagenes, shots: generatedShots, usage } = await generateVisualScriptByPauses(
      tg,
      project.paso1.guion,
      project.paso1.personajes,
      project.idioma,
      project.aspectRatio,
      estilo.promptSuffix,
      shots, // pass pre-computed shots if from transcript
      assetContext,
      project.paso1.locaciones ?? []
    )

    logCost(user.id, proyectoId, {
      type: 'text',
      description: `Guión visual por pausas (${imagenes.length} planos)${useTranscript ? ' [transcript]' : ''}`,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUSD: calcTextCost(model, usage.inputTokens, usage.outputTokens),
    })

    const finalShots = shots ?? generatedShots
    const totalDuration = finalShots[finalShots.length - 1]?.finSeg ?? 0

    project.paso2 = {
      duracionPorImagen: 0,
      imagenesVisuales: imagenes,
      totalShots: imagenes.length,
      sceneBreakdown: finalShots.map(s => s.linea),
    }
    project.status = 'paso2'
    writeProject(user.id, project)

    return NextResponse.json({
      newImages: imagenes,
      totalShots: imagenes.length,
      generatedSoFar: imagenes.length,
      done: true,
      totalDuration,
      source: useTranscript ? 'transcript' : 'script',
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const { searchParams } = new URL(req.url)
  const proyectoId = searchParams.get('proyectoId')
  if (!proyectoId) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const project = readProject(user.id, proyectoId)
  if (!project?.paso1?.guion) return NextResponse.json({ shots: 0 })
  const segments = project.paso3?.transcriptSegments
  if (segments?.length) {
    return NextResponse.json({ shots: segments.length, totalDuration: segments[segments.length - 1]?.end ?? 0, source: 'transcript' })
  }
  const { splitGuionByPauses } = await import('@/lib/gemini')
  const shots = splitGuionByPauses(project.paso1.guion)
  return NextResponse.json({ shots: shots.length, totalDuration: shots[shots.length - 1]?.finSeg ?? 0, source: 'script' })
}
