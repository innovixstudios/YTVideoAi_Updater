import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { listRecursos, saveRecurso, deleteRecurso, readProject } from '@/lib/storage'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    if (!readProject(user.id, id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ recursos: listRecursos(user.id, id) })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    if (!readProject(user.id, id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const form = await req.formData()
    const files = form.getAll('imagenes') as File[]
    if (!files.length) return NextResponse.json({ error: 'Sin archivos' }, { status: 400 })
    const saved: string[] = []
    for (const file of files) {
      if (!file || file.size === 0) continue
      if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) continue
      const buf = Buffer.from(await file.arrayBuffer())
      saved.push(saveRecurso(user.id, id, file.name, buf))
    }
    return NextResponse.json({ saved, recursos: listRecursos(user.id, id) })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    const url = new URL(req.url)
    const filename = url.searchParams.get('filename')
    if (!filename) return NextResponse.json({ error: 'filename requerido' }, { status: 400 })
    deleteRecurso(user.id, id, filename)
    return NextResponse.json({ ok: true, recursos: listRecursos(user.id, id) })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
