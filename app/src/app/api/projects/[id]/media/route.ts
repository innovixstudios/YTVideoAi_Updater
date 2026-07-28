import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { clearProjectMedia, readProject } from '@/lib/storage'

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error

  const { id } = await params
  const proyecto = readProject(user.id, id)
  if (!proyecto) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  clearProjectMedia(user.id, id)
  return NextResponse.json({ ok: true })
}
