import { NextResponse } from 'next/server'
import { readConfig, readProject, writeProject, getProjectDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, imageIndex } = await req.json()
    const config = await readConfig(user.id)

    if (!config.huggingFaceApiKey) {
      return NextResponse.json({ error: 'No HuggingFace API key in settings' }, { status: 400 })
    }

    const project = readProject(user.id, proyectoId)
    const imagen = project?.paso2?.imagenesVisuales?.[imageIndex]
    if (!imagen?.nombreArchivo) {
      return NextResponse.json({ error: 'Image not found' }, { status: 404 })
    }

    const imgDir = path.join(getProjectDir(user.id, proyectoId), 'paso2', 'imagenes')
    const imgPath = path.join(imgDir, imagen.nombreArchivo)
    if (!fs.existsSync(imgPath)) {
      return NextResponse.json({ error: 'Image file not found on disk' }, { status: 404 })
    }

    const imageBuffer = fs.readFileSync(imgPath)

    const hfRes = await fetch(
      'https://router.huggingface.co/hf-inference/models/depth-anything/Depth-Anything-V2-Small',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${config.huggingFaceApiKey}`,
          'Content-Type': 'application/octet-stream',
        },
        body: imageBuffer,
        signal: AbortSignal.timeout(60000),
      }
    )

    if (!hfRes.ok) {
      const err = await hfRes.text()
      return NextResponse.json({ error: `HuggingFace: ${hfRes.status} ${err.slice(0, 200)}` }, { status: 500 })
    }

    const depthBuffer = Buffer.from(await hfRes.arrayBuffer())
    const depthFile = imagen.nombreArchivo.replace(/\.[^.]+$/, '_depth.png')
    fs.writeFileSync(path.join(imgDir, depthFile), depthBuffer)

    project!.paso2!.imagenesVisuales![imageIndex].depthMapFile = depthFile
    writeProject(user.id, project!)

    return NextResponse.json({ depthMapFile: depthFile })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
