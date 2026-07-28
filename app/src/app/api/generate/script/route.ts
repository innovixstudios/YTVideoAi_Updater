import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, readPromptsNarrador, readAssets, readEstilosVisuales, applyPersonajeAsset, reconcileLibraryAssets } from '@/lib/storage'
import { generateScript, getTextGen, reescribirGuionVeoS, pickRelevantAssets } from '@/lib/gemini'
import { DEFAULT_PROMPT_GUION } from '@/lib/defaults'
import { logCost, calcTextCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import { ESTILOS_BUILTIN } from '@/lib/prompts-narrador'
import { resolveMentions, buildAssetContext, buildLibraryReuseBlock, buildAssetCatalog } from '@/lib/assets'

// Past this many saved "personaje" assets, embedding every single one's full ~100-word prompt
// into the script-generation call (buildLibraryReuseBlock) gets expensive/noisy. Above the
// threshold, do a cheap catalog-only pre-pass (pickRelevantAssets) to shortlist candidates first.
const PERSONAJE_LIBRARY_THRESHOLD = 15
import { getAllEstilos } from '@/lib/estilos'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, estiloNarradorId } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    // Save selected style on project
    const selectedId = estiloNarradorId ?? project.estiloNarrador
    if (selectedId) project.estiloNarrador = selectedId

    // Resolve style prompt
    let estiloPrompt = ''
    if (selectedId) {
      const builtin = ESTILOS_BUILTIN.find(e => e.id === selectedId)
      if (builtin) {
        estiloPrompt = builtin.prompt
      } else {
        const userPrompts = readPromptsNarrador(user.id)
        const custom = userPrompts.find(p => p.id === selectedId)
        if (custom) estiloPrompt = custom.prompt
      }
    }

    // Inject @mention assets into prompt
    const allAssets = readAssets(user.id)
    const mentionedAssets = resolveMentions(project.idea, allAssets)
    const assetContext = buildAssetContext(mentionedAssets)
    // "Mantener los mismos personajes/locaciones/props" opted-in at project creation — unlike
    // assetContext above (only what's @-mentioned in the idea), this hands the writer the WHOLE
    // library so it can reuse a match for anything the story calls for, without the user having
    // to type @mentions themselves.
    let assetsParaLibreria = allAssets
    if (project.usarLibreriaAssets && allAssets.filter(a => a.tipo === 'personaje').length > PERSONAJE_LIBRARY_THRESHOLD) {
      const { nombres, usage: pickUsage } = await pickRelevantAssets(tg, project.idea, buildAssetCatalog(allAssets))
      const shortlist = new Set(nombres.map(n => n.toLowerCase()))
      assetsParaLibreria = allAssets.filter(a => a.tipo !== 'personaje' || shortlist.has(a.alias.toLowerCase()))
      logCost(user.id, proyectoId, {
        type: 'text', description: 'Preseleccionar personajes de la librería', model: tg.model,
        inputTokens: pickUsage.inputTokens, outputTokens: pickUsage.outputTokens,
        costUSD: calcTextCost(tg.model, pickUsage.inputTokens, pickUsage.outputTokens),
      })
    }
    const libraryReuseBlock = project.usarLibreriaAssets ? buildLibraryReuseBlock(assetsParaLibreria) : ''

    // Priority of the script prompt:
    //  1) user's custom base prompt (Mis prompts) → drives the script, estilo appended as style
    //  2) selected estilo narrador → drives the script on its own (no default template)
    //  3) built-in default template (only when nothing was configured/selected)
    // Modo 'drama' always writes a real screenplay (ESCENA/ACCIÓN/DIÁLOGO), never a custom
    // narration-style prompt from Mis Prompts/estilo narrador — those are prose-narration
    // templates and don't make sense for a tagged-beat screenplay.
    const isDrama = project.modo === 'drama'
    const userBase = isDrama ? '' : config.promptGuion?.trim()
    let finalPrompt: string
    if (isDrama) {
      // Empty (falsy) — forces generateScript through its JSON/buildScriptPrompt path (the
      // screenplay, via opts.formato below) instead of the narration-prose custom-prompt path.
      finalPrompt = ''
    } else if (userBase) {
      finalPrompt = [
        userBase,
        estiloPrompt ? `\n\nESTILO NARRATIVO A APLICAR:\n${estiloPrompt}` : '',
        assetContext,
      ].join('')
    } else if (estiloPrompt) {
      finalPrompt = [estiloPrompt, assetContext].join('')
    } else {
      finalPrompt = [DEFAULT_PROMPT_GUION, assetContext].join('')
    }

    // VEO S clips are a fixed 8s each, capped at ~13 words/fragment (see reescribirGuionVeoS
    // below) — a guion sized off the usual 140wpm estimate reads back fine out loud, but
    // re-chunks into far more (shorter) fragments than the requested duration implies, since
    // 140wpm content doesn't fit 13 words per 8s. Size the word target to the real packing rate
    // instead, and let generateScript hard-enforce it (a word-count instruction alone isn't
    // reliably respected, especially for a target this tight).
    const { paso1, usage } = await generateScript(
      tg, project.idea,
      project.duracionSegundos, project.idioma,
      finalPrompt, libraryReuseBlock,
      project.modo === 'continuidad'
        ? { noSummarize: true }
        : isDrama
          ? { formato: 'guion' }
          : project.modo === 'veoS'
            ? { targetWords: Math.round((project.duracionSegundos / 8) * 13) }
            : undefined
    )

    logCost(user.id, proyectoId, {
      type: 'text', description: 'Generar guión + metadatos', model: tg.model,
      inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
      costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
    })

    // VEO S clips are a fixed 8s each — re-punctuate the fresh script into ≤13-word sentences
    // (same words, just cut at natural pauses) so each sentence maps cleanly to one 8s clip.
    if (project.modo === 'veoS' && paso1.guion?.trim()) {
      const rw = await reescribirGuionVeoS(tg, paso1.guion, project.idioma)
      paso1.guion = rw.guion
      logCost(user.id, proyectoId, {
        type: 'text', description: 'Re-puntuar guión para VEO S (frases ≤13 palabras)', model: tg.model,
        inputTokens: rw.usage.inputTokens, outputTokens: rw.usage.outputTokens,
        costUSD: calcTextCost(tg.model, rw.usage.inputTokens, rw.usage.outputTokens),
      })
    }

    // "Mantener los mismos personajes" — reconcile whatever the writer decided to reuse (it was
    // told to, via libraryReuseBlock) against the library BEFORE the single-protagonist override
    // below, so an explicit personajeAssetId pick still wins for index 0 either way.
    let reconciledPaso1 = paso1
    if (project.usarLibreriaAssets) reconciledPaso1 = reconcileLibraryAssets(user.id, proyectoId, paso1)

    // An existing "Mis Personajes" asset chosen at project creation takes priority over
    // anything the AI invented — replaces the protagonist with that exact character/image.
    if (project.personajeAssetId) {
      reconciledPaso1.personajes = applyPersonajeAsset(user.id, proyectoId, reconciledPaso1.personajes, project.personajeAssetId)
    } else if (project.estiloVisual && reconciledPaso1.personajes[0]) {
      // Otherwise, a style can pin a fixed protagonist description (e.g. a signature stickman
      // design) — when set, use it verbatim instead of whatever the AI invented.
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
