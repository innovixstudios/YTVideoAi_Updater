import { NextResponse } from 'next/server'
import { readProject, writeProject, applyPersonajeAsset, renamePersonajeInPrompts } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, personajeIndex, assetId, actualizarPrompts } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project?.paso1?.personajes?.[personajeIndex]) return NextResponse.json({ error: 'Personaje not found' }, { status: 404 })

    const oldNombre = project.paso1.personajes[personajeIndex].nombre
    project.paso1.personajes = applyPersonajeAsset(user.id, proyectoId, project.paso1.personajes, assetId, personajeIndex)
    const newPersonaje = project.paso1.personajes[personajeIndex]

    let promptsActualizados = 0
    if (actualizarPrompts) {
      promptsActualizados = renamePersonajeInPrompts(project, oldNombre, newPersonaje.nombre)
    }

    writeProject(user.id, project)
    return NextResponse.json({ personaje: newPersonaje, oldNombre, promptsActualizados })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
