import { NextResponse } from 'next/server'
import { readConfig, saveEstiloCover } from '@/lib/storage'
import { generateStyleCover } from '@/lib/gemini'
import { requireUser } from '@/lib/supabase/api-auth'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { estiloId, promptSuffix, coverPrompt } = await req.json()
    if (!estiloId || !promptSuffix) return NextResponse.json({ error: 'estiloId y promptSuffix requeridos' }, { status: 400 })

    const config = await readConfig(user.id)
    if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })
    const imagenModel = config.geminiImagenModel || 'gemini-2.5-flash-image'

    const base64 = await generateStyleCover(config.geminiApiKey, imagenModel, promptSuffix, coverPrompt)
    const filename = saveEstiloCover(user.id, estiloId, base64)

    return NextResponse.json({ filename })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
