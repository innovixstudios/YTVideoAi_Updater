import { NextResponse } from 'next/server'
import { listLotes } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

// Lists every lote (Modo Masivo batch) for the "folder" cards on the dashboard — separate from
// /api/masivo/lote/[id], which reads a single one.
export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    return NextResponse.json(listLotes(user.id))
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
