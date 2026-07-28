import { requireUser } from '@/lib/supabase/api-auth'
import { downloadSherpaSttModel } from '@/lib/sherpa-stt'

// Despite living under /api/local-tts, this only downloads the offline SPEECH-TO-TEXT model
// now (transcription) — the local TTS engines (Piper/Kokoro/Windows SAPI) were removed in favor
// of ElevenLabs + "Tu programa" (see lib/external-tts.ts). Kept at this path to avoid touching
// the working sherpa-status/sherpa-stt wiring elsewhere.
export async function POST(req: Request) {
  const { error } = await requireUser()
  if (error) return error

  const { engine } = await req.json()
  if (engine !== 'sherpa-stt') {
    return new Response(JSON.stringify({ error: 'Motor desconocido' }) + '\n', { status: 400 })
  }

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: object) => controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'))
      try {
        await downloadSherpaSttModel(percent => send({ type: 'progress', percent }))
        send({ type: 'done' })
      } catch (e) {
        send({ type: 'error', error: String(e) })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } })
}
