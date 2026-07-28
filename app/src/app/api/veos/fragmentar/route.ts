import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { splitGuionIntoFragmentosVeoS } from '@/lib/gemini'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, targetSec, marginSec } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project?.paso1?.guion) return NextResponse.json({ error: 'No script found' }, { status: 400 })

    const fragmentos = splitGuionIntoFragmentosVeoS(project.paso1.guion, targetSec ?? 8, marginSec ?? 3)

    project.veoS = {
      voiceId: project.veoS?.voiceId,
      nombreVoz: project.veoS?.nombreVoz,
      fragmentos: fragmentos.map(f => ({
        index: f.index,
        linea: f.linea,
        inicioSeg: f.inicioSeg,
        finSeg: f.finSeg,
        duracion: f.duracion,
        wordCount: f.wordCount,
        audioGenerado: false,
        videoImportado: false,
      })),
      totalFragmentos: fragmentos.length,
      promptsGenerados: false,
    }
    writeProject(user.id, project)

    return NextResponse.json({ fragmentos: project.veoS.fragmentos, totalFragmentos: fragmentos.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
