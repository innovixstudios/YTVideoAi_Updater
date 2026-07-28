import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, fragmentIndex, campo, prompt } = await req.json()
    if (campo !== 'imagen' && campo !== 'video') return NextResponse.json({ error: 'campo must be imagen or video' }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    const frag = project?.veoSVariable?.fragmentos.find(f => f.index === fragmentIndex)
    if (!frag) return NextResponse.json({ error: 'Fragment not found' }, { status: 404 })

    if (campo === 'imagen') frag.imagenPrompt = prompt
    else frag.videoPrompt = prompt
    writeProject(user.id, project!)

    return NextResponse.json({ fragmentos: project!.veoSVariable!.fragmentos })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
