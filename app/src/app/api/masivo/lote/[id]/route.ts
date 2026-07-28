import { NextResponse } from 'next/server'
import { readLote, deleteLoteRecord, deleteProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(lote)
}

// Deleting a "bulk folder" on the dashboard deletes every project it created too — the whole
// point of grouping them is that they're managed as one unit, so a partial delete (lote gone,
// its projects still cluttering the dashboard loose) would be worse than not grouping at all.
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  for (const item of lote.ideas) {
    if (item.proyectoId) deleteProject(user.id, item.proyectoId)
  }
  deleteLoteRecord(user.id, id)
  return NextResponse.json({ ok: true })
}
