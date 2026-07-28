import { NextResponse } from 'next/server'
import { readConfig } from '@/lib/storage'
import { getVoices } from '@/lib/elevenlabs'
import { requireUser } from '@/lib/supabase/api-auth'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const config = await readConfig(user.id)
    if (!config.elevenLabsApiKey) return NextResponse.json({ error: 'No ElevenLabs API key' }, { status: 400 })
    const voices = await getVoices(config.elevenLabsApiKey)
    return NextResponse.json(voices)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
