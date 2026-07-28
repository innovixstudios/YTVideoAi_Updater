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

    // Modo Variable: same splitter as VEO S clásico (groups consecutive sentences until a time/
    // word cap is hit), just with a much wider cap — 17s target ± 8s margin (so up to ~25s) lets
    // a single topic (e.g. a landscape/establishing shot) hold across several sentences instead
    // of being cut every 8s. maxPalabras scales with the cap (VEO S's 13-word cap was tuned for
    // its ~11s max) so long fragments aren't still artificially capped at a short-clip word count.
    const t = targetSec ?? 17
    const m = marginSec ?? 8
    const maxPalabras = Math.round((t + m) * 1.18)
    const fragmentos = splitGuionIntoFragmentosVeoS(project.paso1.guion, t, m, maxPalabras)

    project.veoSVariable = {
      voiceId: project.veoSVariable?.voiceId,
      nombreVoz: project.veoSVariable?.nombreVoz,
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

    return NextResponse.json({ fragmentos: project.veoSVariable.fragmentos, totalFragmentos: fragmentos.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
