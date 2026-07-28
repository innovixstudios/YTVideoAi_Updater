import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readProject, writeProject, savePersonajeImage } from '@/lib/storage'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    const project = readProject(user.id, id)
    if (!project?.paso1) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const form = await req.formData()
    const indexRaw = form.get('personajeIndex') as string | null
    const file = form.get('image') as File | null
    if (indexRaw === null || !file || file.size === 0) return NextResponse.json({ error: 'Faltan datos' }, { status: 400 })
    if (!file.type.startsWith('image/')) return NextResponse.json({ error: 'El archivo debe ser una imagen' }, { status: 400 })

    const index = parseInt(indexRaw, 10)
    if (!project.paso1.personajes[index]) return NextResponse.json({ error: 'Personaje no encontrado' }, { status: 404 })

    const buffer = Buffer.from(await file.arrayBuffer())
    const filename = savePersonajeImage(user.id, id, index, buffer.toString('base64'))
    project.paso1.personajes[index].imagenFile = filename
    writeProject(user.id, project)

    return NextResponse.json({ filename })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
