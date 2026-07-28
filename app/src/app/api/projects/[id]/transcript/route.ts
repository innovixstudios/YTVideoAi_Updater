import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { TranscriptSegment } from '@/types'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const { segments } = await req.json() as { segments: TranscriptSegment[] }
  const project = readProject(user.id, id)
  if (!project?.paso3) return NextResponse.json({ error: 'No paso3' }, { status: 400 })
  project.paso3.transcriptSegments = segments
  project.paso3.transcriptAprobado = true
  writeProject(user.id, project)
  return NextResponse.json({ ok: true })
}
