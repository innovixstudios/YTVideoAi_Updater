import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readProject, writeProject, saveMusica } from '@/lib/storage'
import { randomUUID } from 'crypto'

// Raw binary body (not multipart/FormData — req.formData() chokes on larger uploads under
// Next.js/undici, see the profile-backup import fix for the same pattern).
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

    const filename = decodeURIComponent(req.headers.get('x-filename') ?? 'pista.mp3')
    const arrayBuffer = await req.arrayBuffer()
    if (!arrayBuffer.byteLength) return NextResponse.json({ error: 'Sin archivo' }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    if (!project) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

    const saved = saveMusica(user.id, proyectoId, filename, Buffer.from(arrayBuffer))

    const track = { id: randomUUID(), nombreArchivo: saved, nombre: filename, volumen: 1 }
    const audioMix = { ...project.audioMix, musica: [...(project.audioMix?.musica ?? []), track] }
    project.audioMix = audioMix
    writeProject(user.id, project)

    return NextResponse.json({ track })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
