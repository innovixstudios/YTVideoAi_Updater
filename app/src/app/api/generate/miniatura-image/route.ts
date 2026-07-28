import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, saveMiniatura, readEstilosVisuales } from '@/lib/storage'
import { generateImage } from '@/lib/gemini'
import { getEstilo } from '@/lib/estilos'
import { logCost, calcImageCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'

const VARIANT_LETTERS = ['a', 'b', 'c', 'd']

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, conceptoIndex, prompt, count } = await req.json()
    const n = Math.min(4, Math.max(1, count ?? 2))
    const config = await readConfig(user.id)
    if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })
    const imagenModel = config.geminiImagenModel || 'gemini-2.5-flash-image'

    const project = readProject(user.id, proyectoId)
    if (!project || !project.paso1?.conceptosMiniaturas) {
      return NextResponse.json({ error: 'Project or concepts not found' }, { status: 404 })
    }

    // The style's own "prompt miniatura" (if the user set one) REPLACES the auto-generated
    // concept prompt entirely — it's the user's own thumbnail prompt for that style. Falls
    // back to the system's concept prompt when the style doesn't define one.
    const estilo = project.estiloVisual ? getEstilo(project.estiloVisual, readEstilosVisuales(user.id)) : null
    const finalPrompt = estilo?.miniaturaPrompt?.trim() || prompt

    // Two (or more) variants per concept so the user can pick a favorite instead of being
    // stuck with whatever the model happened to produce on the first try.
    const filenames: string[] = []
    for (let i = 0; i < n; i++) {
      const base64 = await generateImage(config.geminiApiKey, imagenModel, finalPrompt, '16:9')
      filenames.push(saveMiniatura(user.id, proyectoId, conceptoIndex + 1, base64, n > 1 ? VARIANT_LETTERS[i] : undefined))
    }

    project.paso1.conceptosMiniaturas[conceptoIndex].imagenGenerada = true
    project.paso1.conceptosMiniaturas[conceptoIndex].nombreArchivos = filenames
    project.paso1.conceptosMiniaturas[conceptoIndex].nombreArchivo = filenames[0]
    project.paso1.conceptosMiniaturas[conceptoIndex].prompt = prompt
    writeProject(user.id, project)

    logCost(user.id, proyectoId, {
      type: 'image', description: `Miniatura ${conceptoIndex + 1}`, model: imagenModel,
      images: n, costUSD: calcImageCost(n),
    })

    return NextResponse.json({ filenames })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
