// Zero-config bridge to a separate local program ("Local TTS Studio") that generates voices —
// both apps agree on a fixed port, so the user never types a URL: open both, Framely Studio pings
// this port and the "Tu programa" voice option just appears if something answers.
//
// Contract the OTHER app must implement (plain HTTP, no auth, localhost only):
//   GET  /health                        -> 200 OK (any body) when ready
//   GET  /voices                        -> 200 JSON array: [{ "id": "...", "label": "...", "lang"?: "...", "gender"?: "M"|"F" }, ...]
//   POST /tts                           -> body JSON: { "text": "...", "voiceId"?: "..." }
//                                          response: raw MP3 bytes, Content-Type: audio/mpeg
//                                          (single narration — Clásico/Trailer, one guion at a time)
//   POST /tts-batch?outDir=<abs path>&voiceId?=...
//                                       -> body: text/plain, numbered lines, one per line:
//                                          "1. <texto>\n2. <texto>\n3. <texto>..."
//                                          The program writes one numbered MP3 per line DIRECTLY
//                                          into outDir (creating it if missing) — used for VEO S/
//                                          Variable/Continuidad/Masivo, which have many fragments
//                                          per project. voiceId is now OPTIONAL on both endpoints
//                                          — omit it to use whatever engine/voice the program has
//                                          configured as its own default.
//                                          response: 200 JSON { "files": ["1.mp3", "2.mp3", ...] }
export const EXTERNAL_TTS_PORT = 4877
const BASE = `http://127.0.0.1:${EXTERNAL_TTS_PORT}`

export interface ExternalVoice {
  id: string
  label: string
  lang?: string
  gender?: 'M' | 'F'
}

export async function isExternalTtsAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(800) })
    return res.ok
  } catch {
    return false
  }
}

export async function listExternalVoices(): Promise<ExternalVoice[]> {
  const res = await fetch(`${BASE}/voices`, { signal: AbortSignal.timeout(3000) })
  if (!res.ok) throw new Error('No se pudo obtener la lista de voces de tu programa')
  return res.json()
}

export async function synthesizeExternal(text: string, voiceId?: string): Promise<Buffer> {
  const res = await fetch(`${BASE}/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, ...(voiceId ? { voiceId } : {}) }),
    signal: AbortSignal.timeout(120000),
  })
  if (!res.ok) throw new Error('Tu programa de voces no pudo generar el audio')
  return Buffer.from(await res.arrayBuffer())
}

/** Batch variant for projects with many fragments (VEO S/Variable/Continuidad/Masivo) — tells
 *  the program to write the MP3s directly into `outDir` (normally the project's own audio
 *  folder, so nothing needs copying afterward) instead of returning bytes in the response.
 *  Returns the filenames it reports having written, e.g. ["1.mp3", "2.mp3", ...]. */
export async function synthesizeExternalBatch(numberedLinesTxt: string, outDir: string, voiceId?: string): Promise<string[]> {
  const url = new URL(`${BASE}/tts-batch`)
  url.searchParams.set('outDir', outDir)
  if (voiceId) url.searchParams.set('voiceId', voiceId)
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: numberedLinesTxt,
    signal: AbortSignal.timeout(10 * 60 * 1000),
  })
  if (!res.ok) throw new Error('Tu programa de voces no pudo generar los audios')
  const data = await res.json()
  return Array.isArray(data.files) ? data.files : []
}
