import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, saveVeoSFragmentoAudio, getVeoSFragmentosDir } from '@/lib/storage'
import { generateSpeech } from '@/lib/elevenlabs'
import { synthesizeExternalBatch } from '@/lib/external-tts'
import { logCost, calcAudioCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import { getAudioDuration } from '@/lib/ffmpeg-utils'
import path from 'path'
import fs from 'fs'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, voiceId, nombreVoz, ttsProvider: bodyProvider } = await req.json()
    const config = await readConfig(user.id)
    const ttsProvider: string = bodyProvider ?? config.ttsProvider ?? 'elevenlabs'

    const project = readProject(user.id, proyectoId)
    if (!project?.veoSVariable?.fragmentos?.length) return NextResponse.json({ error: 'No fragments found — run fragmentación first' }, { status: 400 })
    if (ttsProvider === 'elevenlabs' && !config.elevenLabsApiKey) return NextResponse.json({ error: 'No ElevenLabs API key' }, { status: 400 })

    let totalChars = 0
    const audioDir = getVeoSFragmentosDir(user.id, proyectoId)

    if (ttsProvider === 'externo') {
      // One request, one wait — send every fragment's line as a numbered .txt ("1. texto", one
      // per line) and tell the program to write the MP3s directly into this project's own audio
      // folder (outDir) — nothing to copy/unzip afterward, voiceId is optional (empty = the
      // program's own configured default engine/voice).
      const txt = project.veoSVariable.fragmentos.map(f => `${f.index}. ${f.linea}`).join('\n')
      await synthesizeExternalBatch(txt, audioDir, voiceId || undefined)
      const missing = project.veoSVariable.fragmentos.filter(f => !fs.existsSync(path.join(audioDir, `${f.index}.mp3`)))
      if (missing.length) {
        return NextResponse.json({ error: `Tu programa no generó el audio del fragmento #${missing[0].index}` }, { status: 502 })
      }
      for (const frag of project.veoSVariable.fragmentos) {
        const filename = `${frag.index}.mp3`
        frag.audioGenerado = true
        frag.nombreArchivoAudio = filename
        totalChars += frag.linea.length
        const realDur = await getAudioDuration(path.join(audioDir, filename))
        if (realDur > 0) frag.duracion = Math.round(realDur * 10) / 10
      }
    } else {
      for (const frag of project.veoSVariable.fragmentos) {
        const buffer = await generateSpeech(config.elevenLabsApiKey, voiceId, frag.linea)
        const filename = saveVeoSFragmentoAudio(user.id, proyectoId, frag.index, buffer)
        frag.audioGenerado = true
        frag.nombreArchivoAudio = filename
        totalChars += frag.linea.length

        // The estimated duracion (words / reading-speed) rarely matches the real synthesized
        // audio — replace it with the actual measured length so the shot plays exactly as long
        // as its narration, keeping video playback in sync instead of cutting off or trailing.
        const realDur = await getAudioDuration(path.join(audioDir, filename))
        if (realDur > 0) frag.duracion = Math.round(realDur * 10) / 10
      }
    }

    // Re-derive inicioSeg/finSeg cumulatively now that real durations may have shifted things
    let acc = 0
    for (const frag of project.veoSVariable.fragmentos.sort((a, b) => a.index - b.index)) {
      frag.inicioSeg = Math.round(acc * 10) / 10
      acc += frag.duracion
      frag.finSeg = Math.round(acc * 10) / 10
    }

    project.veoSVariable.voiceId = voiceId
    project.veoSVariable.nombreVoz = nombreVoz
    writeProject(user.id, project)

    const providerLabel = ttsProvider === 'externo' ? 'Tu programa' : `ElevenLabs (${nombreVoz})`
    logCost(user.id, proyectoId, {
      type: 'audio',
      description: `VEO S audio por fragmentos (${project.veoSVariable.fragmentos.length}) — ${providerLabel}`,
      model: ttsProvider === 'elevenlabs' ? 'eleven_multilingual_v2' : ttsProvider,
      characters: totalChars,
      costUSD: ttsProvider === 'elevenlabs' ? calcAudioCost(totalChars) : 0,
    })

    return NextResponse.json({ fragmentos: project.veoSVariable.fragmentos })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
