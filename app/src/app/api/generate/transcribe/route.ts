import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, getProjectDir } from '@/lib/storage'
import { requireUser, hasFeature } from '@/lib/supabase/api-auth'
import { logCost, calcSTTCost } from '@/lib/costs'
import { alignSegmentsToShots, type TranscriptSegment } from '@/lib/transcript-align'
import { mergeWhisperChunksToSegments, WHISPER_LANG } from '@/lib/whisper-merge'
import { transcribeSherpaLocal } from '@/lib/sherpa-stt'
import path from 'path'
import fs from 'fs'
import os from 'os'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const _ffmpegRaw: string = require('ffmpeg-static')
// ffmpeg-static returns \ROOT\... on some Windows setups — resolve from package dir instead
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ffmpegBin: string = _ffmpegRaw.startsWith('\\ROOT\\')
  ? path.join(path.dirname(require.resolve('ffmpeg-static/package.json')), process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  : _ffmpegRaw

export type { TranscriptSegment }

// ── ElevenLabs STT ───────────────────────────────────────────────────────────

interface ELWord {
  text: string
  start: number
  end: number
  type: 'word' | 'spacing' | 'audio_event'
}

function groupELWords(words: ELWord[]): TranscriptSegment[] {
  const segments: TranscriptSegment[] = []
  let current: ELWord[] = []
  for (const word of words) {
    if (word.type !== 'word') continue
    current.push(word)
    if (/[.!?…,;]$/.test(word.text.trim())) {
      segments.push({
        text: current.map(w => w.text).join(' ').trim(),
        start: current[0].start,
        end: current[current.length - 1].end,
      })
      current = []
    }
  }
  if (current.length) {
    segments.push({
      text: current.map(w => w.text).join(' ').trim(),
      start: current[0].start,
      end: current[current.length - 1].end,
    })
  }
  return segments
}

async function transcribeElevenLabs(audioBuffer: Buffer, apiKey: string): Promise<TranscriptSegment[]> {
  const formData = new FormData()
  formData.append('audio', new Blob([new Uint8Array(audioBuffer)], { type: 'audio/mpeg' }), 'audio.mp3')
  formData.append('model_id', 'scribe_v1')
  formData.append('timestamps_granularity', 'word')

  const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
    method: 'POST',
    headers: { 'xi-api-key': apiKey },
    body: formData,
  })
  if (!res.ok) throw new Error(`ElevenLabs STT: ${await res.text()}`)
  const data = await res.json()
  return groupELWords(data.words ?? [])
}

// ── Gemini STT ───────────────────────────────────────────────────────────────

// Inline audio must keep the whole request under 20MB — beyond this, upload via Files API
const GEMINI_INLINE_LIMIT = 12 * 1024 * 1024

async function geminiUploadAudio(audioBuffer: Buffer, apiKey: string): Promise<string> {
  const up = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'raw',
      'Content-Type': 'audio/mpeg',
    },
    body: new Uint8Array(audioBuffer),
  })
  if (!up.ok) throw new Error(`Gemini file upload: ${up.status} ${await up.text()}`)
  const meta = await up.json()
  const name: string = meta.file?.name // "files/xxxx"
  let uri: string = meta.file?.uri
  let state: string = meta.file?.state
  if (!name || !uri) throw new Error('Gemini file upload: respuesta sin file uri')

  // Wait until the file is processed and ACTIVE
  const t0 = Date.now()
  while (state === 'PROCESSING' && Date.now() - t0 < 90_000) {
    await new Promise(r => setTimeout(r, 2000))
    const st = await fetch(`https://generativelanguage.googleapis.com/v1beta/${name}?key=${apiKey}`)
    if (!st.ok) break
    const info = await st.json()
    state = info.state
    uri = info.uri ?? uri
  }
  if (state === 'FAILED') throw new Error('Gemini file upload: procesamiento del audio falló')
  return uri
}

// Tolerates truncated JSON (drops the last incomplete object)
function parseSegmentsLoose(raw: string): TranscriptSegment[] {
  try { return JSON.parse(raw) as TranscriptSegment[] } catch { /* try repairs */ }
  const m = raw.match(/\[[\s\S]*/)
  if (m) {
    let s = m[0]
    try { return JSON.parse(s) as TranscriptSegment[] } catch { /* truncated */ }
    const lastBrace = s.lastIndexOf('}')
    if (lastBrace > 0) {
      s = s.slice(0, lastBrace + 1) + ']'
      try { return JSON.parse(s) as TranscriptSegment[] } catch { /* give up */ }
    }
  }
  throw new Error('Gemini STT: could not parse JSON response')
}

async function transcribeGemini(audioBuffer: Buffer, apiKey: string, model: string): Promise<TranscriptSegment[]> {
  const prompt = `Transcribe this audio and return a JSON array of segments.
Each segment is one sentence or clause (split on . ! ? , ; or natural pauses).
Return ONLY valid JSON, no markdown, no explanation.
Format: [{"text":"...", "start": 0.0, "end": 2.3}, ...]
Timestamps in seconds, 1 decimal digit precision.`

  // Large audio → Files API (inline would exceed the 20MB request cap)
  const audioPart = audioBuffer.length > GEMINI_INLINE_LIMIT
    ? { fileData: { mimeType: 'audio/mpeg', fileUri: await geminiUploadAudio(audioBuffer, apiKey) } }
    : { inlineData: { mimeType: 'audio/mpeg', data: audioBuffer.toString('base64') } }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, audioPart] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 32768 },
        safetySettings: [
          { category: 'HARM_CATEGORY_HARASSMENT',        threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_HATE_SPEECH',       threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
        ],
      }),
    }
  )
  if (!res.ok) throw new Error(`Gemini STT: ${await res.text()}`)
  const data = await res.json()
  const raw = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
  if (!raw.trim()) {
    const block = data.promptFeedback?.blockReason
    const finish = data.candidates?.[0]?.finishReason
    if (block === 'PROHIBITED_CONTENT' || finish === 'PROHIBITED_CONTENT') {
      throw new Error('Gemini bloqueó la transcripción de este audio por contenido. Cambia el proveedor STT a "Whisper local" (gratis, sin filtros) en Configuración → APIs.')
    }
    throw new Error(`Gemini STT: respuesta vacía${block ? ` blockReason:${block}` : ''}${finish ? ` finishReason:${finish}` : ''}`)
  }
  return parseSegmentsLoose(raw)
}

// ── Whisper local (HuggingFace Transformers.js) ──────────────────────────────
// NOTE: this server-side path is a LAST-RESORT fallback only (Gemini blocked content AND
// ElevenLabs also failed). The primary Whisper flow now runs in the browser
// (src/lib/client-whisper.ts) so the hosting server never has to spawn ffmpeg or run
// CPU-heavy inference for the common case.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let whisperPipeline: any = null

async function transcribeWhisper(audioPath: string, lang: string): Promise<TranscriptSegment[]> {
  const { execFile } = await import('child_process')
  const { promisify } = await import('util')
  const execFileAsync = promisify(execFile)
  const ffmpegPath = ffmpegBin

  // Export as raw PCM float32 16kHz mono — no WAV header, no AudioContext needed
  const tmpRaw = path.join(os.tmpdir(), `whisper-${Date.now()}.f32`)
  await execFileAsync(ffmpegPath, [
    '-i', audioPath,
    '-ar', '16000',
    '-ac', '1',
    '-f', 'f32le',   // raw float32 little-endian
    '-y', tmpRaw,
  ])

  // Read raw bytes → Float32Array (4 bytes per sample)
  const rawBuffer = fs.readFileSync(tmpRaw)
  fs.unlinkSync(tmpRaw)
  const audio = new Float32Array(rawBuffer.buffer, rawBuffer.byteOffset, rawBuffer.byteLength / 4)

  // Load pipeline once, reuse across requests
  if (!whisperPipeline) {
    // Same fix as kokoro-tts.ts: Next's serverExternalPackages patches the standalone server's
    // loader to route ANY reference to '@huggingface/transformers' (literal import(), or even a
    // Function-constructed one) through a hashed externals chunk that fails at runtime — a plain
    // require() via eval bypasses that (this package ships a real CJS build under the hood).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { pipeline } = eval('require')('@huggingface/transformers') as any
    whisperPipeline = await pipeline(
      'automatic-speech-recognition',
      'onnx-community/whisper-base',
      { dtype: 'fp32' }
    )
  }

  const result = await whisperPipeline!(audio, {
    return_timestamps: true,  // chunk-level timestamps (no cross-attention needed)
    chunk_length_s: 30,
    language: WHISPER_LANG[lang] ?? 'spanish',
    task: 'transcribe',
  }) as { chunks?: Array<{ text: string; timestamp: [number, number] }> }

  return mergeWhisperChunksToSegments(result.chunks ?? [])
}

// ── Route ────────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  if (!hasFeature(user, 'transcription')) {
    return NextResponse.json({ error: 'Tu cuenta no tiene habilitada la transcripción' }, { status: 403 })
  }
  try {
    const { proyectoId } = await req.json()
    const config = await readConfig(user.id)

    const project = readProject(user.id, proyectoId)
    if (!project?.paso3?.audioGenerado || !project.paso3.nombreArchivo) {
      return NextResponse.json({ error: 'No audio generado' }, { status: 400 })
    }

    const audioPath = path.join(getProjectDir(user.id, proyectoId), 'paso3', project.paso3.nombreArchivo)
    if (!fs.existsSync(audioPath)) {
      return NextResponse.json({ error: 'Archivo de audio no encontrado' }, { status: 404 })
    }

    const provider = config.sttProvider ?? 'gemini'
    let segments: TranscriptSegment[]
    const audioBuffer = fs.readFileSync(audioPath)
    // ElevenLabs STT is a real billed API call (unlike Gemini/Whisper here) — track whenever it
    // actually ran (including as a silent fallback) so its cost gets logged, not just TTS.
    let usedElevenLabsSTT = false

    if (provider === 'elevenlabs') {
      if (!config.elevenLabsApiKey) return NextResponse.json({ error: 'No ElevenLabs API key' }, { status: 400 })
      try {
        segments = await transcribeElevenLabs(audioBuffer, config.elevenLabsApiKey)
        usedElevenLabsSTT = true
      } catch (e) {
        const msg = String(e)
        if (msg.includes('missing_permissions') || msg.includes('speech_to_text')) {
          // API key lacks STT permission — fall back to Gemini silently
          if (!config.geminiApiKey) return NextResponse.json({ error: 'ElevenLabs STT no disponible (falta permiso speech_to_text) y no hay Gemini API key como respaldo.' }, { status: 400 })
          const model = config.geminiTextModel || 'gemini-2.5-flash'
          segments = await transcribeGemini(audioBuffer, config.geminiApiKey, model)
        } else {
          throw e
        }
      }
    } else if (provider === 'whisper') {
      segments = await transcribeWhisper(audioPath, project.idioma)
    } else if (provider === 'sherpa') {
      segments = await transcribeSherpaLocal(audioPath)
    } else {
      if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })
      const model = config.geminiTextModel || 'gemini-2.5-flash'
      try {
        segments = await transcribeGemini(audioBuffer, config.geminiApiKey, model)
      } catch (e) {
        const msg = String(e)
        if (msg.includes('PROHIBITED') || msg.includes('bloqueó')) {
          // Gemini content-blocked the audio — fall back: ElevenLabs STT, then local Whisper
          if (config.elevenLabsApiKey) {
            try {
              segments = await transcribeElevenLabs(audioBuffer, config.elevenLabsApiKey)
              usedElevenLabsSTT = true
            } catch {
              segments = await transcribeWhisper(audioPath, project.idioma)
            }
          } else {
            segments = await transcribeWhisper(audioPath, project.idioma)
          }
        } else {
          throw e
        }
      }
    }

    if (!segments.length) {
      return NextResponse.json({ error: `La transcripción (${provider}) no devolvió segmentos. Prueba otro proveedor STT en Configuración.` }, { status: 500 })
    }

    if (usedElevenLabsSTT) {
      const audioDurationSeconds = segments[segments.length - 1]?.end ?? 0
      logCost(user.id, proyectoId, {
        type: 'audio', description: 'Transcripción ElevenLabs (Scribe STT)', model: 'scribe_v1',
        costUSD: calcSTTCost(audioDurationSeconds),
      })
    }

    const shots = (project.paso2?.imagenesVisuales ?? [])
      .filter(i => i.imagenGenerada)
      .sort((a, b) => a.index - b.index)

    const aligned = alignSegmentsToShots(segments, shots)

    if (project.paso2 && aligned.length > 0) {
      project.paso2.imagenesVisuales = project.paso2.imagenesVisuales.map(img => {
        const match = aligned.find(a => a.index === img.index)
        return match ? { ...img, inicioSeg: match.inicioSeg, finSeg: match.finSeg } : img
      })
      writeProject(user.id, project)
    }

    return NextResponse.json({
      provider,
      segments,
      aligned,
      audioDuration: segments[segments.length - 1]?.end ?? 0,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
