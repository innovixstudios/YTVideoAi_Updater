import { NextResponse } from 'next/server'
import { readConfig, writeConfig } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const config = await readConfig(user.id)
    return NextResponse.json(config)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const body = await req.json()
    await writeConfig(user.id, body)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
