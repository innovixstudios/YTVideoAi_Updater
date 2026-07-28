import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readEstiloCovers } from '@/lib/storage'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  return NextResponse.json(readEstiloCovers(user.id))
}
