import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readEstilosVisuales, writeEstilosVisuales } from '@/lib/storage'
import { randomUUID } from 'crypto'
import type { EstiloVisual } from '@/lib/estilos'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  return NextResponse.json(readEstilosVisuales(user.id))
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const body = await req.json() as Partial<EstiloVisual>
  if (!body.label?.trim() || !body.promptSuffix?.trim()) {
    return NextResponse.json({ error: 'label y promptSuffix requeridos' }, { status: 400 })
  }
  const estilos = readEstilosVisuales(user.id)
  const id = body.id ?? randomUUID()
  const idx = estilos.findIndex(e => e.id === id)
  const entry: EstiloVisual = {
    id,
    emoji: body.emoji || '🎨',
    label: body.label.trim(),
    promptSuffix: body.promptSuffix.trim(),
    negative: body.negative?.trim() || undefined,
    coverPrompt: body.coverPrompt?.trim() || undefined,
    personajePrompt: body.personajePrompt?.trim() || undefined,
    miniaturaPrompt: body.miniaturaPrompt?.trim() || undefined,
    esRealista: !!body.esRealista,
  }
  if (idx >= 0) estilos[idx] = entry
  else estilos.push(entry)
  writeEstilosVisuales(user.id, estilos)
  return NextResponse.json(entry)
}

export async function PATCH(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const body = await req.json() as EstiloVisual
  if (!body.id) return NextResponse.json({ error: 'id requerido' }, { status: 400 })
  const estilos = readEstilosVisuales(user.id)
  const idx = estilos.findIndex(e => e.id === body.id)
  if (idx === -1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  estilos[idx] = { ...estilos[idx], ...body }
  writeEstilosVisuales(user.id, estilos)
  return NextResponse.json(estilos[idx])
}

export async function DELETE(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'id requerido' }, { status: 400 })
  const estilos = readEstilosVisuales(user.id).filter(e => e.id !== id)
  writeEstilosVisuales(user.id, estilos)
  return NextResponse.json({ ok: true })
}
