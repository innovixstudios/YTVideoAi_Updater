import { NextResponse } from 'next/server'
import { readProject, writeProject, deleteProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import type { ImagenVisual } from '@/types'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    const project = readProject(user.id, id)
    if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(project)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    const body = await req.json()
    const existing = readProject(user.id, id)
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const { resetImagenes, ...rest } = body
    const updated = { ...existing, ...rest, id }
    if (resetImagenes && updated.paso2?.imagenesVisuales) {
      updated.paso2 = {
        ...updated.paso2,
        imagenesVisuales: updated.paso2.imagenesVisuales.map((img: ImagenVisual) => ({
          ...img,
          imagenGenerada: false,
          nombreArchivo: undefined,
        })),
      }
    }
    writeProject(user.id, updated)
    return NextResponse.json(updated)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await params
    deleteProject(user.id, id)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
