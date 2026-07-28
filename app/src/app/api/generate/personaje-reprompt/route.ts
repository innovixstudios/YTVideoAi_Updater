import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, savePersonajeImage, readEstilosVisuales, getProjectDir } from '@/lib/storage'
import { getTextGen, regeneratePersonajePrompt, generateAssetImage, withDiptychInstruction } from '@/lib/gemini'
import { getEstilo } from '@/lib/estilos'
import { logCost, calcTextCost, calcImageCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

const IMG_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, personajeIndex, estiloId } = await req.json()
    const config = await readConfig(user.id)
    const tg = getTextGen(config)
    if (!tg.apiKey) return NextResponse.json({ error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }, { status: 400 })
    // Rewriting the description is a text-only task (works with whatever provider — DeepSeek
    // included — the user has configured), but regenerating the portrait image always needs
    // Gemini specifically (the only image-gen provider this app has; DeepSeek is text-only).
    // Without a Gemini key, skip just the image step instead of blocking the whole rewrite.
    const puedeRegenerarImagen = !!config.geminiApiKey

    const project = readProject(user.id, proyectoId)
    const personaje = project?.paso1?.personajes?.[personajeIndex]
    if (!personaje) return NextResponse.json({ error: 'Personaje not found' }, { status: 404 })

    const estilo = getEstilo(estiloId ?? project!.estiloVisual ?? 'realista', readEstilosVisuales(user.id))

    // If the user uploaded (or previously generated) a reference image for this character,
    // read it into memory BEFORE it gets overwritten below, so the new image can copy its
    // actual visual appearance/style instead of being re-invented from text alone.
    let referenceImage: { data: string; mimeType: string } | undefined
    if (personaje.imagenFile) {
      const refPath = path.join(getProjectDir(user.id, proyectoId), 'paso1', 'personajes', personaje.imagenFile)
      if (fs.existsSync(refPath)) {
        const ext = (personaje.imagenFile.split('.').pop() || 'png').toLowerCase()
        referenceImage = { data: fs.readFileSync(refPath).toString('base64'), mimeType: IMG_MIME[ext] ?? 'image/png' }
      }
    }

    // If the chosen style has a fixed protagonist prompt pinned, use it verbatim instead of
    // asking the AI to rewrite the character — same rule as when the style is picked at project
    // creation, just applied here for projects where the style gets chosen/changed afterward.
    let newPrompt: string
    if (estilo.personajePrompt?.trim()) {
      newPrompt = withDiptychInstruction(estilo.personajePrompt.trim())
    } else {
      const { prompt, usage } = await regeneratePersonajePrompt(tg, personaje, estilo.label, estilo.promptSuffix)
      newPrompt = withDiptychInstruction(prompt)
      logCost(user.id, proyectoId, {
        type: 'text', description: `Regenerar personaje al estilo ${estilo.label}: ${personaje.nombre}`, model: tg.model,
        inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
        costUSD: calcTextCost(tg.model, usage.inputTokens, usage.outputTokens),
      })
    }

    let filename: string | undefined = personaje.imagenFile
    if (puedeRegenerarImagen) {
      const imagenModel = config.geminiImagenModel || 'gemini-2.5-flash-image'
      const base64 = await generateAssetImage(config.geminiApiKey, imagenModel, newPrompt, referenceImage)
      filename = savePersonajeImage(user.id, proyectoId, personajeIndex, base64)
      logCost(user.id, proyectoId, {
        type: 'image', description: `Imagen personaje (${estilo.label}): ${personaje.nombre}`, model: imagenModel,
        images: 1, costUSD: calcImageCost(1),
      })
    }

    project!.paso1!.personajes[personajeIndex] = { ...personaje, prompt: newPrompt, imagenFile: filename }
    writeProject(user.id, project!)

    return NextResponse.json({
      prompt: newPrompt,
      filename,
      ...(puedeRegenerarImagen ? {} : { warning: 'Texto reescrito. La imagen NO se regeneró (falta API key de Gemini) — se mantuvo la anterior.' }),
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
