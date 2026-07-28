import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject } from '@/lib/storage'
import { logCost, calcTextCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import { getTextGen, textComplete } from '@/lib/textgen'
import { extractJSON } from '@/lib/gemini'

const langName: Record<string, string> = { es: 'Spanish', en: 'English', pt: 'Portuguese' }

type Campo = 'titulosSEO' | 'titulosMiniatura' | 'descripcion' | 'etiquetas'

function buildPrompt(campo: Campo, guion: string, idea: string, lang: string): string {
  const l = langName[lang] ?? 'Spanish'
  const base = `You are a YouTube SEO expert. Generate ALL content in ${l}. Return ONLY valid JSON, no markdown, no explanation.\n\nVideo script:\n${guion.slice(0, 3000)}\n\nVideo idea: ${idea}\n\n`

  switch (campo) {
    case 'titulosSEO':
      return base + `Generate 5 different SEO-optimized YouTube titles for this video. Make them click-worthy, use power words, include relevant keywords. Return JSON: {"titulosSEO": ["title1","title2","title3","title4","title5"]}`
    case 'titulosMiniatura':
      return base + `Generate 3 short punchy thumbnail titles (max 6 words each) that work as visual text overlay on a thumbnail. High impact, emotional, curiosity-driving. Return JSON: {"titulosMiniatura": ["title1","title2","title3"]}`
    case 'descripcion':
      return base + `Write a full YouTube video description with: hook in first 2 lines, content summary, call to action, relevant keywords naturally integrated. Return JSON: {"descripcion": "full description here"}`
    case 'etiquetas':
      return base + `Generate 15-20 relevant YouTube tags/hashtags for this video. Mix broad and specific terms. Return JSON: {"etiquetas": "tag1, tag2, tag3, ..."}`
  }
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, campo } = await req.json() as { proyectoId: string; campo: Campo }
    if (!campo) return NextResponse.json({ error: 'campo requerido' }, { status: 400 })

    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project?.paso1?.guion) return NextResponse.json({ error: 'No hay guión generado' }, { status: 404 })

    const prompt = buildPrompt(campo, project.paso1.guion, project.idea, project.idioma)
    const res = await textComplete(tg, { prompt })
    const parsed = JSON.parse(extractJSON(res.text))

    logCost(user.id, proyectoId, {
      type: 'text', description: `Regenerar SEO: ${campo}`, model: tg.model,
      inputTokens: res.usage.inputTokens, outputTokens: res.usage.outputTokens,
      costUSD: calcTextCost(tg.model, res.usage.inputTokens, res.usage.outputTokens),
    })

    // Save current value to history before replacing (keep last 5)
    const hist = project.paso1.seoHistorial ?? {}
    const MAX = 5
    if (campo === 'titulosSEO' && project.paso1.titulosSEO?.length)
      hist.titulosSEO = [...(hist.titulosSEO ?? []), project.paso1.titulosSEO].slice(-MAX)
    else if (campo === 'titulosMiniatura' && project.paso1.titulosMiniatura?.length)
      hist.titulosMiniatura = [...(hist.titulosMiniatura ?? []), project.paso1.titulosMiniatura].slice(-MAX)
    else if (campo === 'descripcion' && project.paso1.descripcion)
      hist.descripcion = [...(hist.descripcion ?? []), project.paso1.descripcion].slice(-MAX)
    else if (campo === 'etiquetas' && project.paso1.etiquetas)
      hist.etiquetas = [...(hist.etiquetas ?? []), project.paso1.etiquetas].slice(-MAX)

    project.paso1 = { ...project.paso1, ...parsed, seoHistorial: hist }
    writeProject(user.id, project)
    return NextResponse.json({ ...parsed, seoHistorial: hist })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
