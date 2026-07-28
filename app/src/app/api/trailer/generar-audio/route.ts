import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, saveTrailerAudio } from '@/lib/storage'
import { generateSpeech } from '@/lib/elevenlabs'
import { synthesizeExternal } from '@/lib/external-tts'
import { logCost, calcAudioCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, voiceId, nombreVoz, ttsProvider: bodyProvider } = await req.json()
    const config = await readConfig(user.id)
    const ttsProvider: string = bodyProvider ?? config.ttsProvider ?? 'elevenlabs'

    const project = readProject(user.id, proyectoId)
    if (!project?.trailer?.guion) return NextResponse.json({ error: 'Generá el guion del trailer primero' }, { status: 400 })

    const guion = project.trailer.guion

    let buffer: Buffer
    if (ttsProvider === 'externo') {
      buffer = await synthesizeExternal(guion, voiceId)
    } else {
      if (!config.elevenLabsApiKey) return NextResponse.json({ error: 'No ElevenLabs API key' }, { status: 400 })
      buffer = await generateSpeech(config.elevenLabsApiKey, voiceId, guion)
    }

    const filename = saveTrailerAudio(user.id, proyectoId, buffer)

    if (ttsProvider === 'elevenlabs') {
      logCost(user.id, proyectoId, {
        type: 'audio', description: `Audio TTS ElevenLabs — trailer (${nombreVoz})`, model: 'eleven_multilingual_v2',
        characters: guion.length, costUSD: calcAudioCost(guion.length),
      })
    } else {
      logCost(user.id, proyectoId, {
        type: 'audio', description: `Audio TTS Tu programa — trailer (${nombreVoz})`,
        model: ttsProvider, characters: guion.length, costUSD: 0,
      })
    }

    project.trailer = { ...project.trailer, voiceId, nombreVoz, ttsProvider, audioGenerado: true, nombreArchivoAudio: filename, exportado: false }
    writeProject(user.id, project)

    return NextResponse.json({ nombreArchivoAudio: filename })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
