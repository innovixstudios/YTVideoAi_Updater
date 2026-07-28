import { NextResponse } from 'next/server'
import { readConfig } from '@/lib/storage'
import { analyzeStyleFromImage } from '@/lib/gemini'
import { requireUser } from '@/lib/supabase/api-auth'

const IMG_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const config = await readConfig(user.id)
    if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })

    const form = await req.formData()
    const file = form.get('imagen') as File | null
    if (!file || file.size === 0) return NextResponse.json({ error: 'Imagen requerida' }, { status: 400 })

    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    const mimeType = IMG_MIME[ext] ?? file.type ?? 'image/jpeg'
    const buf = Buffer.from(await file.arrayBuffer())
    const base64 = buf.toString('base64')

    const model = config.geminiTextModel || 'gemini-2.5-flash'
    const result = await analyzeStyleFromImage(config.geminiApiKey, model, base64, mimeType)

    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
