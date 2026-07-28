import { NextResponse } from 'next/server'
import { readProject, writeProject, saveVeoSFragmentoVideo } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const fd = await req.formData()
    const proyectoId = fd.get('proyectoId') as string | null
    const indexRaw = fd.get('index') as string | null
    const file = fd.get('video') as File | null
    if (!proyectoId || !indexRaw || !file) return NextResponse.json({ error: 'Missing params' }, { status: 400 })

    const index = parseInt(indexRaw, 10)
    const project = readProject(user.id, proyectoId)
    if (!project?.veoSVariable) return NextResponse.json({ error: 'No veoS data' }, { status: 400 })
    const frag = project.veoSVariable.fragmentos.find(f => f.index === index)
    if (!frag) return NextResponse.json({ error: `Fragment ${index} not found` }, { status: 404 })

    const ext = (file.name.split('.').pop() || 'mp4').toLowerCase()
    const buffer = Buffer.from(await file.arrayBuffer())
    const filename = saveVeoSFragmentoVideo(user.id, proyectoId, index, buffer, ext)

    // Lets a fragment missing its video clip use a still image as a stand-in instead of
    // blocking the whole export — the exporter loops this as a static frame for the
    // fragment's duration (see veos/exportar/route.ts) rather than reading it as a video stream.
    const esImagen = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)

    frag.videoImportado = true
    frag.nombreArchivoVideo = filename
    frag.videoEsImagen = esImagen
    writeProject(user.id, project)

    return NextResponse.json({ filename, index })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
