import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, saveVeoSFragmentoImagen, getProjectDir, readEstiloCovers, getUserDir } from '@/lib/storage'
import { generateImage } from '@/lib/gemini'
import { logCost, calcImageCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

const IMG_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, fragmentIndex } = await req.json()
    const config = await readConfig(user.id)
    if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })
    const imagenModel = config.geminiImagenModel || 'gemini-2.5-flash-image'

    const project = readProject(user.id, proyectoId)
    const frag = project?.veoSVariable?.fragmentos.find(f => f.index === fragmentIndex)
    if (!frag?.imagenPrompt) return NextResponse.json({ error: 'Fragment or imagenPrompt not found' }, { status: 404 })

    const referenceImages: { data: string; mimeType: string; name: string; role?: 'personaje' | 'estilo' }[] = []
    const personajesDir = project!.paso1
      ? path.join(getProjectDir(user.id, proyectoId), 'paso1', 'personajes')
      : null
    // No per-fragment character tagging in VEO S yet — attach any project personaje whose name
    // is mentioned in this fragment's own image prompt text.
    const promptLower = frag.imagenPrompt.toLowerCase()
    for (const p of project!.paso1?.personajes ?? []) {
      if (!p.imagenFile || !personajesDir) continue
      const baseName = p.nombre.toLowerCase().split(/[\s(]/)[0]
      if (!promptLower.includes(baseName)) continue
      const fp = path.join(personajesDir, p.imagenFile)
      if (!fs.existsSync(fp)) continue
      const ext = (p.imagenFile.split('.').pop() || 'png').toLowerCase()
      referenceImages.push({ data: fs.readFileSync(fp).toString('base64'), mimeType: IMG_MIME[ext] ?? 'image/png', name: p.nombre })
    }

    // Anchor visual style consistency via the project's estilo cover image, same as the classic pipeline.
    if (project!.estiloVisual) {
      const covers = readEstiloCovers(user.id)
      const coverFile = covers[project!.estiloVisual]
      if (coverFile) {
        const fp = path.join(getUserDir(user.id), 'estilos-covers', coverFile)
        if (fs.existsSync(fp)) {
          const ext = (coverFile.split('.').pop() || 'png').toLowerCase()
          referenceImages.push({ data: fs.readFileSync(fp).toString('base64'), mimeType: IMG_MIME[ext] ?? 'image/png', name: 'estilo visual', role: 'estilo' })
        }
      }
    }

    const base64 = await generateImage(config.geminiApiKey, imagenModel, frag.imagenPrompt, project!.aspectRatio, referenceImages)
    const filename = saveVeoSFragmentoImagen(user.id, proyectoId, fragmentIndex, base64)

    frag.imagenGenerada = true
    frag.nombreArchivoImagen = filename
    writeProject(user.id, project!)

    logCost(user.id, proyectoId, {
      type: 'image', description: `VEO S imagen fragmento ${fragmentIndex}`, model: imagenModel,
      images: 1, costUSD: calcImageCost(1),
    })

    return NextResponse.json({ filename })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
