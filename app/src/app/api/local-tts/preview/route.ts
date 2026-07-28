import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { getLocalTtsDir } from '@/lib/storage'
import { synthesizeExternal } from '@/lib/external-tts'
import { describeError } from '@/lib/download-utils'
import path from 'path'
import fs from 'fs'

const SAMPLE_TEXT = 'Hola, así suena esta voz para tu narración.'

// Synthesizes (and caches) a short fixed sample per voice, so users can hear it before
// committing to it for a whole project — cached under _local-tts/_previews since the sample
// text never changes for a given voiceId, no need to regenerate it every time it's played.
export async function POST(req: Request) {
  const { error } = await requireUser()
  if (error) return error

  const { engine, voiceId } = await req.json() as { engine: 'externo'; voiceId: string }
  if (!engine || !voiceId) return NextResponse.json({ error: 'Faltan engine/voiceId' }, { status: 400 })
  if (engine !== 'externo') return NextResponse.json({ error: 'Motor desconocido' }, { status: 400 })

  const previewsDir = path.join(getLocalTtsDir(), '_previews')
  fs.mkdirSync(previewsDir, { recursive: true })
  const outputPath = path.join(previewsDir, `externo-${voiceId.replace(/[^a-z0-9_-]/gi, '_')}.mp3`)

  try {
    if (!fs.existsSync(outputPath)) {
      fs.writeFileSync(outputPath, await synthesizeExternal(SAMPLE_TEXT, voiceId))
    }

    const raw = fs.readFileSync(outputPath)
    // A 0-byte (or otherwise truncated) file means the engine crashed/was killed mid-write but
    // still created the file — treat that the same as a failure below instead of serving it,
    // or the browser's <audio> just fails with a useless "no supported source" error and the
    // user is stuck with a permanently-broken cached preview for that voice.
    if (raw.length === 0) throw new Error('Tu programa generó un archivo de audio vacío')
    const buffer = Buffer.from(raw)
    return new NextResponse(buffer, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } })
  } catch (e) {
    // Whatever partial/corrupt file survives must not be served as a false "cache hit" on the
    // next attempt.
    try { fs.rmSync(outputPath, { force: true }) } catch { /* best effort */ }
    return NextResponse.json({ error: describeError(e) }, { status: 500 })
  }
}
