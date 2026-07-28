import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readPromptsNarrador, writePromptsNarrador } from '@/lib/storage'
import { randomUUID } from 'crypto'
import type { EstiloNarrador } from '@/lib/prompts-narrador'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  return NextResponse.json(readPromptsNarrador(user.id))
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const body = await req.json() as Partial<EstiloNarrador>
  if (!body.nombre?.trim() || !body.prompt?.trim()) {
    return NextResponse.json({ error: 'nombre y prompt requeridos' }, { status: 400 })
  }
  const prompts = readPromptsNarrador(user.id)
  // If id provided (builtin override), replace existing or append
  const id = body.id ?? randomUUID()
  const idx = prompts.findIndex(p => p.id === id)
  const entry: EstiloNarrador = {
    id,
    emoji: body.emoji || '✍️',
    nombre: body.nombre.trim(),
    prompt: body.prompt.trim(),
  }
  if (idx >= 0) prompts[idx] = entry
  else prompts.push(entry)
  writePromptsNarrador(user.id, prompts)
  return NextResponse.json(entry)
}

export async function PATCH(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const body = await req.json() as EstiloNarrador
  if (!body.id) return NextResponse.json({ error: 'id requerido' }, { status: 400 })
  const prompts = readPromptsNarrador(user.id)
  const idx = prompts.findIndex(p => p.id === body.id)
  if (idx === -1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  prompts[idx] = { ...prompts[idx], ...body }
  writePromptsNarrador(user.id, prompts)
  return NextResponse.json(prompts[idx])
}

export async function DELETE(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'id requerido' }, { status: 400 })
  const prompts = readPromptsNarrador(user.id).filter(p => p.id !== id)
  writePromptsNarrador(user.id, prompts)
  return NextResponse.json({ ok: true })
}
