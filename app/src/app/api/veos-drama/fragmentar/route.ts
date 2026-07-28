import { NextResponse } from 'next/server'
import { readProject, writeProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { splitGuionDrama } from '@/lib/gemini'

// Deterministic parse (no AI call) — the guion is already a real screenplay (ESCENA/ACCIÓN/
// DIÁLOGO tagged lines, see generateScript's opts.formato:'guion'), so splitting it into one 8s
// fragment per beat is a plain text parse, not another model round-trip.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project?.paso1?.guion) return NextResponse.json({ error: 'No script found' }, { status: 400 })

    const beats = splitGuionDrama(project.paso1.guion)
    if (!beats.length) {
      return NextResponse.json({ error: 'No se pudo parsear el guion como escenas/acción/diálogo — regenerá el guion primero' }, { status: 400 })
    }

    project.drama = {
      fragmentos: beats.map(b => ({
        index: b.index,
        linea: b.linea,
        inicioSeg: (b.index - 1) * 8,
        finSeg: b.index * 8,
        duracion: b.duracion,
        wordCount: b.wordCount,
        // No separate audio/TTS step exists for Drama — Veo 3.1 bakes the voice performance
        // into the generated video itself, so this is always true (never gates the pipeline).
        audioGenerado: true,
        videoImportado: false,
        // Keep the clip's own embedded audio (its baked-in voice) — Drama has no narration
        // track to mix in instead, unlike the other VEO S-family modes.
        muted: false,
        escena: b.escena,
        tipoBeat: b.tipoBeat,
        personajeHabla: b.personajeHabla,
      })),
      totalFragmentos: beats.length,
      promptsGenerados: false,
    }
    writeProject(user.id, project)

    return NextResponse.json({ fragmentos: project.drama.fragmentos, totalFragmentos: beats.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
