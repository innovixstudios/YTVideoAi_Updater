import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readProject, writeProject, saveAudio } from '@/lib/storage'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    const project = readProject(user.id, id)
    if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const form = await req.formData()
    const file = form.get('audio') as File | null
    if (!file || file.size === 0) return NextResponse.json({ error: 'Sin audio' }, { status: 400 })
    if (!file.type.startsWith('audio/')) return NextResponse.json({ error: 'El archivo debe ser de audio' }, { status: 400 })
    const buf = Buffer.from(await file.arrayBuffer())
    const filename = saveAudio(user.id, id, buf)
    // Fresh audio invalidates any previous transcript — user must re-transcribe
    project.paso3 = {
      voiceId: '',
      nombreVoz: `Audio propio (${file.name})`,
      audioGenerado: true,
      nombreArchivo: filename,
      transcriptSegments: undefined,
      transcriptAprobado: false,
    }
    writeProject(user.id, project)
    return NextResponse.json({ ok: true, filename })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
