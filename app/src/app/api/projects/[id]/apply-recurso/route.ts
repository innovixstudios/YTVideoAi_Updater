import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readProject, writeProject, readRecursoBuffer, saveImageBuffer } from '@/lib/storage'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    const { shotIndex, recursoFilename } = await req.json()
    if (recursoFilename == null || shotIndex == null) {
      return NextResponse.json({ error: 'shotIndex y recursoFilename requeridos' }, { status: 400 })
    }
    const proyecto = readProject(user.id, id)
    if (!proyecto) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const buf = readRecursoBuffer(user.id, id, recursoFilename)
    if (!buf) return NextResponse.json({ error: 'Recurso no encontrado' }, { status: 404 })

    const ext = (recursoFilename.split('.').pop() || 'png').toLowerCase()
    const nombreArchivo = saveImageBuffer(user.id, id, buf, ext === 'jpg' ? 'jpeg' : ext)

    const imgs = proyecto.paso2?.imagenesVisuales ?? []
    const idx = imgs.findIndex(i => i.index === shotIndex)
    if (idx === -1) return NextResponse.json({ error: 'Plano no encontrado' }, { status: 404 })

    imgs[idx] = { ...imgs[idx], nombreArchivo, imagenGenerada: true, depthMapFile: undefined }
    proyecto.paso2!.imagenesVisuales = imgs
    writeProject(user.id, proyecto)
    return NextResponse.json(proyecto)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
