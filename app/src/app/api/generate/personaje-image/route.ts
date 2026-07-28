import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, savePersonajeImage, readEstilosVisuales } from '@/lib/storage'
import { generateAssetImage } from '@/lib/gemini'
import { getEstilo } from '@/lib/estilos'
import { logCost, calcImageCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, personajeIndex, prompt, estiloId } = await req.json()
    const config = await readConfig(user.id)
    if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })
    const imagenModel = config.geminiImagenModel || 'gemini-2.5-flash-image'

    const project = readProject(user.id, proyectoId)
    if (!project?.paso1?.personajes?.[personajeIndex]) return NextResponse.json({ error: 'Personaje not found' }, { status: 404 })

    const basePrompt = prompt || project.paso1.personajes[personajeIndex].prompt
    // Style is applied for this image generation only — doesn't overwrite the saved prompt text
    // (that's what "Regenerar personaje" does instead).
    const estilo = getEstilo(estiloId ?? project.estiloVisual ?? 'realista', readEstilosVisuales(user.id))
    const styledPrompt = `${basePrompt}\n\nArt style: ${estilo.promptSuffix}`

    const base64 = await generateAssetImage(config.geminiApiKey, imagenModel, styledPrompt)
    const filename = savePersonajeImage(user.id, proyectoId, personajeIndex, base64)

    project.paso1.personajes[personajeIndex].imagenFile = filename
    writeProject(user.id, project)

    logCost(user.id, proyectoId, {
      type: 'image', description: `Imagen personaje: ${project.paso1.personajes[personajeIndex].nombre}`, model: imagenModel,
      images: 1, costUSD: calcImageCost(1),
    })

    return NextResponse.json({ filename })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
