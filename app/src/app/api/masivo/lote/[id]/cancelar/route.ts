import { NextResponse } from 'next/server'
import { readLote, writeLote } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

// Marks every idea still waiting on Veo (never exported, never errored) as cancelled — for when
// the 15s folder-watcher poll is stuck forever because a clip never actually showed up (Veo
// failed silently, wrong filename, etc.). Ideas already 'exportado' or 'error' are untouched.
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  for (const item of lote.ideas) {
    if (item.estado !== 'exportado' && item.estado !== 'error') {
      item.estado = 'error'
      item.error = 'Cancelado por el usuario'
    }
  }
  lote.status = 'completado'
  writeLote(user.id, lote)
  return NextResponse.json(lote)
}
