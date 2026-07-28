import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, saveImage, readAssets, getAssetsDir, getProjectDir, readEstiloCovers, getUserDir } from '@/lib/storage'
import { generateImage } from '@/lib/gemini'
import { logCost, calcImageCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'
import { extractMentions } from '@/lib/assets'
import path from 'path'
import fs from 'fs'

const IMG_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, imagenIndex } = await req.json()
    const config = await readConfig(user.id)
    if (!config.geminiApiKey) return NextResponse.json({ error: 'No Gemini API key' }, { status: 400 })
    const imagenModel = config.geminiImagenModel || 'gemini-2.5-flash-image'

    const project = readProject(user.id, proyectoId)
    if (!project || !project.paso2) return NextResponse.json({ error: 'Project or paso2 not found' }, { status: 404 })

    const imagen = project.paso2.imagenesVisuales[imagenIndex]
    if (!imagen) return NextResponse.json({ error: 'Image not found' }, { status: 404 })

    // Collect reference images for any @asset that appears in this shot (for character consistency)
    const assets = readAssets(user.id)
    const mentionedSlugs = new Set<string>([
      ...extractMentions(imagen.prompt || ''),
      ...(imagen.personajesReferenciados ?? []).map(n => n.toLowerCase().replace(/^@/, '')),
    ])
    const referenceImages: { data: string; mimeType: string; name: string; role?: 'personaje' | 'estilo' }[] = []
    const assetsDir = getAssetsDir(user.id)
    for (const asset of assets) {
      if (!asset.imagenFile) continue
      const matches = mentionedSlugs.has(asset.nombre.toLowerCase()) || mentionedSlugs.has(asset.alias.toLowerCase())
      if (!matches) continue
      const fp = path.join(assetsDir, asset.imagenFile)
      if (!fs.existsSync(fp)) continue
      const ext = (asset.imagenFile.split('.').pop() || 'jpg').toLowerCase()
      referenceImages.push({ data: fs.readFileSync(fp).toString('base64'), mimeType: IMG_MIME[ext] ?? 'image/jpeg', name: `@${asset.nombre}` })
    }

    // Also attach reference images generated for this project's own personajes (paso1),
    // matched by first-word of their name (e.g. "Narrador" matches "Narrador (Protagonista)")
    const baseName = (n: string) => n.toLowerCase().split(/[\s(]/)[0]
    const referencedBaseNames = new Set((imagen.personajesReferenciados ?? []).map(baseName))
    const personajesDir = project.paso1
      ? path.join(getProjectDir(user.id, proyectoId), 'paso1', 'personajes')
      : null
    for (const p of project.paso1?.personajes ?? []) {
      if (!p.imagenFile || !personajesDir) continue
      if (!referencedBaseNames.has(baseName(p.nombre))) continue
      const fp = path.join(personajesDir, p.imagenFile)
      if (!fs.existsSync(fp)) continue
      const ext = (p.imagenFile.split('.').pop() || 'png').toLowerCase()
      referenceImages.push({ data: fs.readFileSync(fp).toString('base64'), mimeType: IMG_MIME[ext] ?? 'image/png', name: p.nombre })
    }

    // Anchor visual style consistency — Gemini has no memory across independent generation
    // calls, so each shot can drift stylistically without a reference image. Prefer the
    // dedicated cover image for the project's chosen estilo (stable, purpose-made); fall back
    // to the first already-generated shot in this project if no cover exists yet.
    let styleRefPath: string | null = null
    if (project.estiloVisual) {
      const covers = readEstiloCovers(user.id)
      const coverFile = covers[project.estiloVisual]
      if (coverFile) {
        const fp = path.join(getUserDir(user.id), 'estilos-covers', coverFile)
        if (fs.existsSync(fp)) styleRefPath = fp
      }
    }
    if (!styleRefPath) {
      const firstGenerated = project.paso2.imagenesVisuales.find(i => i.index !== imagen.index && i.imagenGenerada && i.nombreArchivo)
      if (firstGenerated?.nombreArchivo) {
        const fp = path.join(getProjectDir(user.id, proyectoId), 'paso2', 'imagenes', firstGenerated.nombreArchivo)
        if (fs.existsSync(fp)) styleRefPath = fp
      }
    }
    if (styleRefPath) {
      const ext = (styleRefPath.split('.').pop() || 'png').toLowerCase()
      referenceImages.push({ data: fs.readFileSync(styleRefPath).toString('base64'), mimeType: IMG_MIME[ext] ?? 'image/png', name: 'estilo visual', role: 'estilo' })
    }

    const base64 = await generateImage(
      config.geminiApiKey,
      imagenModel,
      imagen.prompt,
      project.aspectRatio,
      referenceImages
    )

    const filename = saveImage(user.id, proyectoId, imagenIndex + 1, base64)
    project.paso2.imagenesVisuales[imagenIndex].imagenGenerada = true
    project.paso2.imagenesVisuales[imagenIndex].nombreArchivo = filename
    writeProject(user.id, project)

    logCost(user.id, proyectoId, {
      type: 'image', description: `Imagen ${imagenIndex + 1}`, model: imagenModel,
      images: 1, costUSD: calcImageCost(1),
    })

    return NextResponse.json({ filename, base64 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
