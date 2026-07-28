import { NextResponse } from 'next/server'
import { readProject, writeProject, getVeoSFragmentosDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { getAudioDuration } from '@/lib/ffmpeg-utils'
import path from 'path'

// Re-measures each fragment's ALREADY-generated audio file and fixes frag.duracion to match —
// no TTS call, no cost, just reading the real file length. For projects generated before
// duration-syncing existed, or if it's ever out of sync for any other reason.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId } = await req.json()
    const project = readProject(user.id, proyectoId)
    if (!project?.veoSVariable?.fragmentos?.length) return NextResponse.json({ error: 'No hay fragmentos' }, { status: 400 })

    const audioDir = getVeoSFragmentosDir(user.id, proyectoId)
    let fixed = 0

    for (const frag of project.veoSVariable.fragmentos) {
      if (!frag.audioGenerado || !frag.nombreArchivoAudio) continue
      const realDur = await getAudioDuration(path.join(audioDir, frag.nombreArchivoAudio))
      if (realDur > 0) {
        const rounded = Math.round(realDur * 10) / 10
        if (rounded !== frag.duracion) fixed++
        frag.duracion = rounded
      }
    }

    let acc = 0
    for (const frag of project.veoSVariable.fragmentos.sort((a, b) => a.index - b.index)) {
      frag.inicioSeg = Math.round(acc * 10) / 10
      acc += frag.duracion
      frag.finSeg = Math.round(acc * 10) / 10
    }

    writeProject(user.id, project)
    return NextResponse.json({ fragmentos: project.veoSVariable.fragmentos, fixed })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
