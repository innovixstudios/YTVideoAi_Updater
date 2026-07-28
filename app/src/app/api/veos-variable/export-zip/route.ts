import { NextResponse } from 'next/server'
import { readProject, getVeoSVideosDir, getVeoSFragmentosDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { zipSync } from 'fflate'
import path from 'path'
import fs from 'fs'

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

// VEO S has no single continuous timeline like the classic pipeline (each fragment is its own
// imported clip + its own audio) — so "exportar proyecto" here means a zip of the raw clips and
// narration audio renumbered in order, ready to drop into any NLE's bin in sequence.
export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const url = new URL(req.url)
  const proyectoId = url.searchParams.get('proyectoId')
  if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

  const project = readProject(user.id, proyectoId)
  if (!project?.veoSVariable?.fragmentos?.length) return NextResponse.json({ error: 'No hay fragmentos' }, { status: 404 })

  const frags = [...project.veoSVariable.fragmentos].sort((a, b) => a.index - b.index)
  const videosDir = getVeoSVideosDir(user.id, proyectoId)
  const audioDir = getVeoSFragmentosDir(user.id, proyectoId)

  const files: Record<string, Uint8Array> = {}
  frags.forEach((f, i) => {
    if (f.videoImportado && f.nombreArchivoVideo) {
      const p = path.join(videosDir, f.nombreArchivoVideo)
      if (fs.existsSync(p)) {
        const ext = path.extname(f.nombreArchivoVideo) || '.mp4'
        files[`video/${pad(i + 1)}${ext}`] = new Uint8Array(fs.readFileSync(p))
      }
    }
    if (f.audioGenerado && f.nombreArchivoAudio) {
      const p = path.join(audioDir, f.nombreArchivoAudio)
      if (fs.existsSync(p)) {
        const ext = path.extname(f.nombreArchivoAudio) || '.mp3'
        files[`audio/${pad(i + 1)}${ext}`] = new Uint8Array(fs.readFileSync(p))
      }
    }
    files[`guion/${pad(i + 1)}.txt`] = new Uint8Array(Buffer.from(f.linea ?? '', 'utf-8'))
  })

  if (!Object.keys(files).length) return NextResponse.json({ error: 'No hay archivos para exportar' }, { status: 404 })

  const zipped = zipSync(files, { level: 6 })
  const nombre = project.nombre?.replace(/[^a-z0-9_\- ]/gi, '') ?? 'proyecto'
  return new NextResponse(new Uint8Array(zipped), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${nombre}_veos_pack.zip"`,
    },
  })
}
