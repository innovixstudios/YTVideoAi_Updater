import { NextResponse } from 'next/server'
import { readLote, writeLote, deleteProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

// Resets one failed idea back to 'pendiente' so the next generar-automatico run (the client
// calls it again with the SAME loteId right after this, not crearLote — this route only resets
// state) picks it back up. Whatever partial project it had gets deleted rather than left
// orphaned — a full redo is simpler and safer than trying to resume from whichever exact step
// failed (guion vs audio vs prompts), and the guion re-generation cost is a single small text call.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { itemId } = await req.json()
  const item = lote.ideas.find(i => i.id === itemId)
  if (!item) return NextResponse.json({ error: 'Idea no encontrada en este lote' }, { status: 404 })

  if (item.proyectoId) deleteProject(user.id, item.proyectoId)
  item.proyectoId = undefined
  item.startIndex = undefined
  item.endIndex = undefined
  item.error = undefined
  item.estado = 'pendiente'
  lote.status = 'generando'
  writeLote(user.id, lote)

  return NextResponse.json(lote)
}
