import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readEstilosVisuales, applyPersonajeAsset, reconcileLibraryAssets, readAssets } from '@/lib/storage'
import { analyzeScript, getTextGen, reescribirGuionVeoS, pickRelevantAssets } from '@/lib/gemini'
import { logCost, calcTextCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import { getAllEstilos } from '@/lib/estilos'
import { buildLibraryReuseBlock, buildAssetCatalog } from '@/lib/assets'

// Same threshold/reasoning as /api/generate/script — see PERSONAJE_LIBRARY_THRESHOLD there.
const PERSONAJE_LIBRARY_THRESHOLD = 15

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, guion } = await req.json()
    if (!guion?.trim()) return NextResponse.json({ error: 'No script provided' }, { status: 400 })

    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    // VEO S clips are a fixed 8s each — re-punctuate the pasted script into ≤13-word sentences
    // (same words, just cut at natural pauses) BEFORE analyzing, so the stored guion and all
    // downstream fragmentation work from the short-sentence version.
    let guionFinal = guion.trim()
    if (project.modo === 'veoS') {
      const rw = await reescribirGuionVeoS(tg, guionFinal, project.idioma)
      guionFinal = rw.guion
      logCost(user.id, proyectoId, {
        type: 'text', description: 'Re-puntuar guión para VEO S (frases ≤13 palabras)', model: tg.model,
        inputTokens: rw.usage.inputTokens, outputTokens: rw.usage.outputTokens,
        costUSD: calcTextCost(tg.model, rw.usage.inputTokens, rw.usage.outputTokens),
      })
    }

    let assetsParaLibreria = readAssets(user.id)
    if (project.usarLibreriaAssets && assetsParaLibreria.filter(a => a.tipo === 'personaje').length > PERSONAJE_LIBRARY_THRESHOLD) {
      const { nombres, usage: pickUsage } = await pickRelevantAssets(tg, guionFinal, buildAssetCatalog(assetsParaLibreria))
      const shortlist = new Set(nombres.map(n => n.toLowerCase()))
      assetsParaLibreria = assetsParaLibreria.filter(a => a.tipo !== 'personaje' || shortlist.has(a.alias.toLowerCase()))
      logCost(user.id, proyectoId, {
        type: 'text', description: 'Preseleccionar personajes de la librería', model: tg.model,
        inputTokens: pickUsage.inputTokens, outputTokens: pickUsage.outputTokens,
        costUSD: calcTextCost(tg.model, pickUsage.inputTokens, pickUsage.outputTokens),
      })
    }
    const libraryReuseBlock = project.usarLibreriaAssets ? buildLibraryReuseBlock(assetsParaLibreria) : ''
    const { paso1, usage } = await analyzeScript(tg, guionFinal, project.idioma, libraryReuseBlock)

    logCost(user.id, proyectoId, {
      type: 'text', description: 'Analizar guión propio', model: tg.model,
      inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
      costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
    })

    // "Mantener los mismos personajes" — reconcile whatever the analyst matched against the
    // library BEFORE the single-protagonist override below, so an explicit personajeAssetId
    // pick still wins for index 0 either way.
    let reconciledPaso1 = paso1
    if (project.usarLibreriaAssets) reconciledPaso1 = reconcileLibraryAssets(user.id, proyectoId, paso1)

    // An existing "Mis Personajes" asset chosen at project creation takes priority; otherwise a
    // style can pin a fixed protagonist description — either way, use it verbatim instead of
    // what the AI extracted from the pasted script, so the character stays identical across projects.
    if (project.personajeAssetId) {
      reconciledPaso1.personajes = applyPersonajeAsset(user.id, proyectoId, reconciledPaso1.personajes, project.personajeAssetId)
    } else if (project.estiloVisual && reconciledPaso1.personajes[0]) {
      const estilo = getAllEstilos(readEstilosVisuales(user.id)).find(e => e.id === project.estiloVisual)
      if (estilo?.personajePrompt?.trim()) reconciledPaso1.personajes[0].prompt = estilo.personajePrompt.trim()
    }

    project.paso1 = reconciledPaso1
    writeProject(user.id, project)
    return NextResponse.json(reconciledPaso1)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
