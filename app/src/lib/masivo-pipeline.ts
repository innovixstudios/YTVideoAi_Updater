// Shared building blocks for Modo Masivo's per-idea pipeline (audio synthesis, prompt generation)
// — extracted out of generar-automatico/route.ts so the same logic can be re-run standalone by
// the "Reintentar audio" / "Reintentar" endpoints without redoing steps that already succeeded.
import { writeProject, saveVeoSFragmentoAudio, getVeoSFragmentosDir } from '@/lib/storage'
import { generateVeoSPromptsBatch, generateDramaScenePrompts } from '@/lib/gemini'
import { generateSpeech } from '@/lib/elevenlabs'
import { synthesizeExternalBatch, isExternalTtsAvailable } from '@/lib/external-tts'
import { getAudioDuration } from '@/lib/ffmpeg-utils'
import { logCost, calcTextCost, calcAudioCost } from '@/lib/costs'
import type { EstiloVisual } from '@/lib/estilos'
import type { TextGenCfg } from '@/lib/textgen'
import type { Config, Lote, Proyecto, VeoSFragment, Paso1Data } from '@/types'
import path from 'path'
import fs from 'fs'

const BATCH_SIZE = 8

// Drama has no separate audio step (Veo bakes the voice in) — only narración needs this. Mutates
// `fragmentos` in place (audioGenerado/nombreArchivoAudio/duracion) and persists the project.
export async function synthesizeIdeaAudio(
  userId: string,
  lote: Lote,
  project: Proyecto,
  fragmentos: VeoSFragment[],
  config: Config,
  log: (msg: string) => void,
  isCancelled: () => boolean = () => false
): Promise<void> {
  const audioDir = getVeoSFragmentosDir(userId, project.id)
  let totalChars = 0
  log(`Idea "${project.nombre}": generando audio de ${fragmentos.length} fragmento(s) vía ${lote.ttsProvider ?? '(sin definir → cae en ElevenLabs)'}`)

  if (lote.ttsProvider === 'externo') {
    // Don't fail just because the companion voice program isn't open yet — park here and poll
    // every 5s until it answers, instead of erroring out over something the user can fix by just
    // opening the program.
    let waited = false
    while (!(await isExternalTtsAvailable())) {
      waited = true
      if (isCancelled()) throw new Error('Cancelado por el usuario')
      await new Promise(r => setTimeout(r, 5000))
    }
    if (waited) log(`Idea "${project.nombre}": programa de voces detectado, sigue`)
    const txt = fragmentos.map(f => `${f.index}. ${f.linea}`).join('\n')
    log(`Idea "${project.nombre}": POST http://127.0.0.1:4877/tts-batch?outDir=${audioDir}${lote.voiceId ? `&voiceId=${lote.voiceId}` : ''} — ${fragmentos.length} línea(s), ${txt.length} caracteres`)
    // Empty voiceId is valid — the external program falls back to whatever engine/voice is
    // already set as default in its own UI. Files land DIRECTLY in audioDir (outDir), nothing
    // to copy/unzip afterward.
    await synthesizeExternalBatch(txt, audioDir, lote.voiceId || undefined)
    const missing = fragmentos.filter(f => !fs.existsSync(path.join(audioDir, `${f.index}.mp3`)))
    if (missing.length) throw new Error(`Tu programa no generó el audio del fragmento #${missing[0].index}`)
    for (const frag of fragmentos) {
      const filename = `${frag.index}.mp3`
      frag.audioGenerado = true
      frag.nombreArchivoAudio = filename
      totalChars += frag.linea.length
      const realDur = await getAudioDuration(path.join(audioDir, filename))
      if (realDur > 0) frag.duracion = Math.round(realDur * 10) / 10
    }
    log(`Idea "${project.nombre}": ${fragmentos.length} audio(s) guardado(s) en ${audioDir}`)
  } else {
    log(`Idea "${project.nombre}": generando vía ElevenLabs, voiceId=${lote.voiceId}`)
    for (const frag of fragmentos) {
      const buffer = await generateSpeech(config.elevenLabsApiKey, lote.voiceId!, frag.linea)
      const filename = saveVeoSFragmentoAudio(userId, project.id, frag.index, buffer)
      frag.audioGenerado = true
      frag.nombreArchivoAudio = filename
      totalChars += frag.linea.length
      const realDur = await getAudioDuration(path.join(audioDir, filename))
      if (realDur > 0) frag.duracion = Math.round(realDur * 10) / 10
    }
    log(`Idea "${project.nombre}": ${fragmentos.length} audio(s) generado(s) por ElevenLabs`)
  }

  // Re-derive inicioSeg/finSeg cumulatively now that real durations may have shifted things —
  // same as /api/veos/audio does for normal (non-Masivo) projects.
  let acc = 0
  for (const frag of fragmentos.sort((a, b) => a.index - b.index)) {
    frag.inicioSeg = Math.round(acc * 10) / 10
    acc += frag.duracion
    frag.finSeg = Math.round(acc * 10) / 10
  }
  project.veoS!.voiceId = lote.voiceId
  project.veoS!.nombreVoz = lote.nombreVoz
  writeProject(userId, project)

  logCost(userId, project.id, {
    type: 'audio',
    description: `Modo Masivo: audio por fragmentos (${fragmentos.length})`,
    model: lote.ttsProvider === 'elevenlabs' ? 'eleven_multilingual_v2' : (lote.ttsProvider ?? 'externo'),
    characters: totalChars,
    costUSD: lote.ttsProvider === 'elevenlabs' ? calcAudioCost(totalChars) : 0,
  })
}

// Generates every fragment's video/imagen prompt (drama scenes vs veoS batches) and marks
// promptsGenerados. Mutates `fragmentos` in place and persists the project.
export async function generateIdeaPrompts(
  userId: string,
  tg: TextGenCfg,
  isDrama: boolean,
  lote: Lote,
  project: Proyecto,
  fragmentos: VeoSFragment[],
  reconciled: Paso1Data,
  estilo: EstiloVisual
): Promise<void> {
  if (isDrama) {
    const escenas = Array.from(new Set(fragmentos.map(f => f.escena ?? '')))
    for (const escena of escenas) {
      const beats = fragmentos.filter(f => (f.escena ?? '') === escena)
      const { prompts, usage } = await generateDramaScenePrompts(
        tg, escena, beats.map(b => ({ tipoBeat: b.tipoBeat ?? 'accion', personajeHabla: b.personajeHabla, linea: b.linea })),
        reconciled.personajes, reconciled.locaciones, lote.idioma, estilo.promptSuffix, lote.aspectRatio, reconciled.contexto
      )
      beats.forEach((frag, idx) => { frag.videoPrompt = prompts[idx] })
      logCost(userId, project.id, {
        type: 'text', description: `Modo Masivo: prompts drama (escena)`, model: tg.model,
        inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
        costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
      })
    }
    project.drama!.promptsGenerados = true
  } else {
    let lastLocacion = undefined as typeof reconciled.locaciones[number] | undefined
    let lastPrompt: string | undefined
    for (let startIdx = 0; startIdx < fragmentos.length; startIdx += BATCH_SIZE) {
      const batch = fragmentos.slice(startIdx, startIdx + BATCH_SIZE)
      const { prompts, usage, lastLocacion: nextLocacion } = await generateVeoSPromptsBatch(
        tg, batch, reconciled.personajes, lote.idioma, lote.aspectRatio, 'imagen',
        estilo.promptSuffix, '', reconciled.locaciones, lastLocacion, lastPrompt, reconciled.contexto
      )
      lastLocacion = nextLocacion
      const byIndex = new Map(prompts.map(p => [p.index, p]))
      for (const frag of batch) { const p = byIndex.get(frag.index); if (p?.imagenPrompt) frag.imagenPrompt = p.imagenPrompt }
      lastPrompt = batch[batch.length - 1]?.imagenPrompt ?? lastPrompt
      logCost(userId, project.id, {
        type: 'text', description: `Modo Masivo: prompts (fragmentos ${startIdx + 1}-${startIdx + batch.length})`, model: tg.model,
        inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
        costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
      })
    }
    project.veoS!.promptsGenerados = true
  }
  writeProject(userId, project)
}
