import { NextResponse } from 'next/server'
import { listProjects, writeProject, getProjectStorageBytes } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { Proyecto } from '@/types'
import { randomUUID } from 'crypto'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const projects = listProjects(user.id).map(p => ({
      ...p,
      storageBytes: getProjectStorageBytes(user.id, p.id),
    }))
    return NextResponse.json(projects)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const body = await req.json()
    const now = new Date().toISOString()
    const proyecto: Proyecto = {
      id: randomUUID(),
      nombre: body.nombre || body.idea.slice(0, 60),
      idea: body.idea,
      duracionSegundos: body.duracionSegundos,
      idioma: body.idioma,
      aspectRatio: body.aspectRatio,
      ...(body.estiloNarrador ? { estiloNarrador: body.estiloNarrador } : {}),
      ...(body.modo ? { modo: body.modo } : {}),
      ...(body.estiloVisual ? { estiloVisual: body.estiloVisual } : {}),
      ...(body.personajeAssetId ? { personajeAssetId: body.personajeAssetId } : {}),
      ...(body.usarLibreriaAssets ? { usarLibreriaAssets: true } : {}),
      status: 'paso1',
      creadoEn: now,
      actualizadoEn: now,
      ...(body.guion?.trim() ? {
        paso1: {
          guion: body.guion.trim(),
          guionAprobado: false,
          guia: '',
          personajes: [],
          locaciones: [],
          props: [],
          titulosSEO: [],
          titulosMiniatura: [],
          descripcion: '',
          etiquetas: '',
        }
      } : {}),
    }
    writeProject(user.id, proyecto)
    return NextResponse.json(proyecto)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
