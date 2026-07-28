import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readConfig } from '@/lib/storage'
import { generateAssetImage } from '@/lib/gemini'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { prompt } = await req.json()
    if (!prompt || !String(prompt).trim()) return NextResponse.json({ error: 'prompt requerido' }, { status: 400 })

    const config = await readConfig(user.id)
    if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })
    const imagenModel = config.geminiImagenModel || 'gemini-2.5-flash-image'

    const base64 = await generateAssetImage(config.geminiApiKey, imagenModel, prompt)
    return NextResponse.json({ base64 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
