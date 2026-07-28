import { NextResponse } from 'next/server'
import { readConfig } from '@/lib/storage'
import { generateBulkIdeas, getTextGen } from '@/lib/gemini'
import { requireUser } from '@/lib/supabase/api-auth'
import type { Language } from '@/types'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { tema, cantidad, idioma } = await req.json() as { tema: string; cantidad: number; idioma: Language }
    if (!tema?.trim()) return NextResponse.json({ error: 'Falta describir el tema' }, { status: 400 })
    if (!cantidad || cantidad < 1 || cantidad > 300) return NextResponse.json({ error: 'Cantidad inválida (1-300)' }, { status: 400 })

    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const { ideas } = await generateBulkIdeas(tg, tema, cantidad, idioma)
    return NextResponse.json({ ideas })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
