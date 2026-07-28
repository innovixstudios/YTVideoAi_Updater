import { ElevenLabsVoice } from '@/types'

const BASE = 'https://api.elevenlabs.io/v1'

export async function getVoices(apiKey: string): Promise<ElevenLabsVoice[]> {
  const res = await fetch(`${BASE}/voices`, {
    headers: { 'xi-api-key': apiKey },
  })
  if (!res.ok) throw new Error(`ElevenLabs error: ${res.status}`)
  const data = await res.json()
  return data.voices as ElevenLabsVoice[]
}

// ElevenLabs hard limit is 10 000 chars per request — split long scripts into
// chunks on paragraph/sentence boundaries and stitch them together.
const TTS_MAX_CHARS = 9000

function splitTextForTTS(text: string, maxLen = TTS_MAX_CHARS): string[] {
  if (text.length <= maxLen) return [text]

  // First break into paragraph/sentence pieces that each fit
  const pieces: string[] = []
  for (const para of text.split(/\n+/)) {
    if (para.length <= maxLen) { pieces.push(para); continue }
    let cur = ''
    for (const s of para.split(/(?<=[.!?…])\s+/)) {
      if ((cur + ' ' + s).trim().length > maxLen) {
        if (cur.trim()) pieces.push(cur.trim())
        cur = s
      } else {
        cur = cur ? cur + ' ' + s : s
      }
    }
    if (cur.trim()) pieces.push(cur.trim())
  }

  // Then greedily pack pieces into chunks
  const chunks: string[] = []
  let current = ''
  for (const piece of pieces) {
    if ((current + '\n' + piece).trim().length > maxLen) {
      if (current.trim()) chunks.push(current.trim())
      current = piece
    } else {
      current = current ? current + '\n' + piece : piece
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

export async function generateSpeech(
  apiKey: string,
  voiceId: string,
  text: string
): Promise<Buffer> {
  const chunks = splitTextForTTS(text)
  const buffers: Buffer[] = []
  const prevRequestIds: string[] = []

  for (const chunk of chunks) {
    const res = await fetch(`${BASE}/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: chunk,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
        // Request stitching: keeps prosody continuous across chunks
        ...(prevRequestIds.length ? { previous_request_ids: prevRequestIds.slice(-3) } : {}),
      }),
    })
    if (!res.ok) {
      const err = await res.text()
      throw new Error(`ElevenLabs TTS error: ${res.status} ${err}`)
    }
    const reqId = res.headers.get('request-id')
    if (reqId) prevRequestIds.push(reqId)
    buffers.push(Buffer.from(await res.arrayBuffer()))
  }

  return Buffer.concat(buffers)
}
