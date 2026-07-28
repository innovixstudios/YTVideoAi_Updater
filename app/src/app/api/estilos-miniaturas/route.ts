import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readEstilosMiniaturas, writeEstilosMiniaturas } from '@/lib/storage'
import { randomUUID } from 'crypto'
import type { EstiloMiniatura } from '@/lib/estilos-miniaturas'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  return NextResponse.json(readEstilosMiniaturas(user.id))
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const body = await req.json() as Partial<EstiloMiniatura>
  if (!body.nombre?.trim() || !body.prompt?.trim()) {
    return NextResponse.json({ error: 'nombre y prompt requeridos' }, { status: 400 })
  }
  const estilos = readEstilosMiniaturas(user.id)
  const id = body.id ?? randomUUID()
  const idx = estilos.findIndex(e => e.id === id)
  const entry: EstiloMiniatura = { id, emoji: body.emoji || '🖼️', nombre: body.nombre.trim(), prompt: body.prompt.trim() }
  if (idx >= 0) estilos[idx] = entry; else estilos.push(entry)
  writeEstilosMiniaturas(user.id, estilos)
  return NextResponse.json(entry)
}

export async function PATCH(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const body = await req.json() as EstiloMiniatura
  if (!body.id) return NextResponse.json({ error: 'id requerido' }, { status: 400 })
  const estilos = readEstilosMiniaturas(user.id)
  const idx = estilos.findIndex(e => e.id === body.id)
  if (idx === -1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  estilos[idx] = { ...estilos[idx], ...body }
  writeEstilosMiniaturas(user.id, estilos)
  return NextResponse.json(estilos[idx])
}

export async function DELETE(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await req.json()
  writeEstilosMiniaturas(user.id, readEstilosMiniaturas(user.id).filter(e => e.id !== id))
  return NextResponse.json({ ok: true })
}
