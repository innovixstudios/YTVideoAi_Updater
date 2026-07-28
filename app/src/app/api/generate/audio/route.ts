import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, saveAudio, getProjectDir } from '@/lib/storage'
import { generateSpeech } from '@/lib/elevenlabs'
import { synthesizeExternal } from '@/lib/external-tts'
import { logCost, calcAudioCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import type { Config } from '@/types'
import path from 'path'
import fs from 'fs'

async function autoTranscribe(audioPath: string, config: Config) {
  try {
    const provider = config.sttProvider ?? 'gemini'

    if (provider === 'elevenlabs' && config.elevenLabsApiKey) {
      const audioBuffer = fs.readFileSync(audioPath)
      const formData = new FormData()
      formData.append('audio', new Blob([new Uint8Array(audioBuffer)], { type: 'audio/mpeg' }), 'audio.mp3')
      formData.append('model_id', 'scribe_v1')
      formData.append('timestamps_granularity', 'word')
      const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: { 'xi-api-key': config.elevenLabsApiKey },
        body: formData,
      })
      if (res.ok) {
        const data = await res.json()
        return groupELWords(data.words ?? [])
      }
      // missing_permissions → fall through to Gemini
      const errText = await res.text()
      if (!errText.includes('missing_permissions') && !errText.includes('speech_to_text')) return null
      // fall through to Gemini below
    }

    // Default: Gemini
    if (!config.geminiApiKey) return null
    const audioBuffer = fs.readFileSync(audioPath)
    const base64Audio = audioBuffer.toString('base64')
    const model = config.geminiTextModel || 'gemini-2.5-flash'
    const prompt = `Transcribe this audio and return a JSON array of segments.
Each segment is one sentence or clause (split on . ! ? , ; or natural pauses).
Return ONLY valid JSON, no markdown. Format: [{"text":"...", "start": 0.0, "end": 2.3}, ...]
Timestamps in seconds, 1 decimal digit.`

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.geminiApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: 'audio/mpeg', data: base64Audio } }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        }),
      }
    )
    if (!res.ok) return null
    const data = await res.json()
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '[]'
    try { return JSON.parse(raw) } catch { return null }
  } catch { return null }
}

interface ELWord { text: string; start: number; end: number; type: string }
function groupELWords(words: ELWord[]) {
  const segments: Array<{ text: string; start: number; end: number }> = []
  let current: ELWord[] = []
  for (const word of words) {
    if (word.type !== 'word') continue
    current.push(word)
    if (/[.!?…,;]$/.test(word.text.trim())) {
      segments.push({ text: current.map(w => w.text).join(' ').trim(), start: current[0].start, end: current[current.length - 1].end })
      current = []
    }
  }
  if (current.length) segments.push({ text: current.map(w => w.text).join(' ').trim(), start: current[0].start, end: current[current.length - 1].end })
  return segments
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, voiceId, nombreVoz, ttsProvider: bodyProvider } = await req.json()
    const config = await readConfig(user.id)
    const ttsProvider: string = bodyProvider ?? config.ttsProvider ?? 'elevenlabs'

    const project = readProject(user.id, proyectoId)
    if (!project || !project.paso1) return NextResponse.json({ error: 'Project or paso1 not found' }, { status: 404 })

    const cleanGuion = project.paso1.guion.replace(/\n{3,}/g, '\n\n').trim()

    let buffer: Buffer
    if (ttsProvider === 'externo') {
      buffer = await synthesizeExternal(cleanGuion, voiceId)
    } else {
      if (!config.elevenLabsApiKey) return NextResponse.json({ error: 'No ElevenLabs API key' }, { status: 400 })
      buffer = await generateSpeech(config.elevenLabsApiKey, voiceId, cleanGuion)
    }

    const filename = saveAudio(user.id, proyectoId, buffer)

    if (ttsProvider === 'elevenlabs') {
      logCost(user.id, proyectoId, {
        type: 'audio', description: `Audio TTS ElevenLabs (${nombreVoz})`, model: 'eleven_multilingual_v2',
        characters: cleanGuion.length, costUSD: calcAudioCost(cleanGuion.length),
      })
    } else {
      logCost(user.id, proyectoId, {
        type: 'audio', description: `Audio TTS Tu programa (${nombreVoz})`,
        model: ttsProvider, characters: cleanGuion.length, costUSD: 0,
      })
    }

    project.paso3 = { voiceId, nombreVoz, audioGenerado: true, nombreArchivo: filename }
    project.status = 'paso3'
    writeProject(user.id, project)

    // Auto-transcribe
    const audioPath = path.join(getProjectDir(user.id, proyectoId), 'paso3', filename)
    const segments = await autoTranscribe(audioPath, config)
    if (segments && segments.length > 0) {
      project.paso3.transcriptSegments = segments
      writeProject(user.id, project)
    }

    return NextResponse.json({ filename, transcribed: !!(segments && segments.length > 0) })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
