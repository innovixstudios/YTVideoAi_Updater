import { NextResponse } from 'next/server'
import { readCosts, getTotalCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const entries = readCosts(user.id, id)
  const total = getTotalCost(user.id, id)
  return NextResponse.json({ entries, total })
}
