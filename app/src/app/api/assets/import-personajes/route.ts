import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readAssets, writeAssets, readConfig } from '@/lib/storage'
import { getTextGen, classifyPersonajesTags } from '@/lib/gemini'
import { parsePersonajesBloque } from '@/lib/assets'
import { randomUUID } from 'crypto'
import type { Asset } from '@/lib/assets'

const CLASSIFY_BATCH = 25

// Bulk-creates "personaje" assets from the pasted text format (see parsePersonajesBloque):
// blank-line-separated blocks, "Name.\n<full prompt>". Classifies age/gender/ethnicity/economic
// status in batches (not one call per character — 200 of them would mean 200 round trips) so the
// resulting library is immediately filterable/searchable in Mis Personajes.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { text } = await req.json() as { text: string }
    if (!text?.trim()) return NextResponse.json({ error: 'Texto requerido' }, { status: 400 })

    const parsed = parsePersonajesBloque(text)
    if (!parsed.length) return NextResponse.json({ error: 'No se pudo interpretar ningún personaje del texto — revisá el formato (Nombre. seguido del prompt, separados por línea en blanco).' }, { status: 400 })

    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key configurada — necesaria para clasificar los tags` }, { status: 400 })

    const allTags: Awaited<ReturnType<typeof classifyPersonajesTags>>['tags'] = []
    for (let i = 0; i < parsed.length; i += CLASSIFY_BATCH) {
      const batch = parsed.slice(i, i + CLASSIFY_BATCH)
      const { tags } = await classifyPersonajesTags(tg, batch)
      allTags.push(...tags)
    }

    const now = new Date().toISOString()
    const nuevos: Asset[] = parsed.map((p, i) => {
      const t = allTags[i] ?? {}
      return {
        id: randomUUID(),
        nombre: p.nombre.toLowerCase().replace(/\s+/g, '_'),
        alias: p.nombre,
        tipo: 'personaje',
        prompt: p.prompt,
        creadoEn: now,
        actualizadoEn: now,
        edad: t.edad as Asset['edad'],
        genero: t.genero as Asset['genero'],
        etnia: t.etnia,
        nivelEconomico: t.nivelEconomico as Asset['nivelEconomico'],
        rol: t.rol as Asset['rol'],
        estiloArte: t.estiloArte as Asset['estiloArte'],
      }
    })

    const assets = readAssets(user.id)
    writeAssets(user.id, [...assets, ...nuevos])

    return NextResponse.json({ creados: nuevos.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
