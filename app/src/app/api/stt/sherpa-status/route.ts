import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { isSherpaSttInstalled, deleteSherpaSttModel } from '@/lib/sherpa-stt'

export async function GET() {
  const { error } = await requireUser()
  if (error) return error
  return NextResponse.json({ installed: isSherpaSttInstalled() })
}

export async function DELETE() {
  const { error } = await requireUser()
  if (error) return error
  deleteSherpaSttModel()
  return NextResponse.json({ ok: true })
}
