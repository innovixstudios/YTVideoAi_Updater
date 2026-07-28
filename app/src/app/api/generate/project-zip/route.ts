import { NextResponse } from 'next/server'
import { readProject, getProjectDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { TranscriptSegment } from '@/types'
import { zipSync, strToU8 } from 'fflate'
import path from 'path'
import fs from 'fs'

function toFCPDur(sec: number, fps = 30): string {
  return `${Math.round(sec * fps)}/${fps}s`
}

function buildFCPXML(
  name: string,
  shots: Array<{ zipName: string; inicioSeg: number; duracion: number }>,
  totalDur: number,
  fps = 30
): string {
  const assetLines = shots.map((s, i) =>
    `    <asset id="r${i + 2}" name="${s.zipName}" src="file://${s.zipName}" start="0s" duration="${toFCPDur(s.duracion, fps)}" hasVideo="1" hasAudio="0" format="r1"/>`
  ).join('\n')

  const clipLines = shots.map((s, i) =>
    `            <clip name="${s.zipName}" offset="${toFCPDur(s.inicioSeg, fps)}" duration="${toFCPDur(s.duracion, fps)}" start="0s">
              <video ref="r${i + 2}" offset="0s" duration="${toFCPDur(s.duracion, fps)}" start="0s"/>
            </clip>`
  ).join('\n')

  const audioRef = `r${shots.length + 2}`
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" name="FFVideoFormat1080p${fps}" frameDuration="1/${fps}s" width="1920" height="1080"/>
${assetLines}
    <asset id="${audioRef}" name="audio" src="file://audio.mp3" start="0s" duration="${toFCPDur(totalDur, fps)}" hasVideo="0" hasAudio="1"/>
  </resources>
  <library>
    <event name="${name}">
      <project name="${name}">
        <sequence format="r1" duration="${toFCPDur(totalDur, fps)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
${clipLines}
            <audio ref="${audioRef}" offset="0s" duration="${toFCPDur(totalDur, fps)}" start="0s" role="dialogue.dialogue-1"/>
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`
}

function buildSRT(segs: TranscriptSegment[]): string {
  return segs.map((s, i) => {
    const fmt = (sec: number) => {
      const h = Math.floor(sec / 3600)
      const m = Math.floor((sec % 3600) / 60)
      const ss = Math.floor(sec % 60)
      const ms = Math.round((sec % 1) * 1000)
      return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')},${String(ms).padStart(3,'0')}`
    }
    return `${i + 1}\n${fmt(s.start)} --> ${fmt(s.end)}\n${s.text}`
  }).join('\n\n')
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { proyectoId, timings } = await req.json()
    const project = readProject(user.id, proyectoId)

    if (!project?.paso2?.imagenesVisuales?.length) {
      return NextResponse.json({ error: 'No hay imágenes generadas' }, { status: 400 })
    }
    if (!project?.paso3?.nombreArchivo) {
      return NextResponse.json({ error: 'No hay audio generado' }, { status: 400 })
    }

    const projectDir = getProjectDir(user.id, proyectoId)
    const imgDir = path.join(projectDir, 'paso2', 'imagenes')
    const audioPath = path.join(projectDir, 'paso3', project.paso3.nombreArchivo)
    const durBase = project.paso2.duracionPorImagen || 4

    const imagenes = project.paso2.imagenesVisuales
      .filter(i => i.imagenGenerada && i.nombreArchivo)
      .sort((a, b) => a.index - b.index)

    const shots = imagenes.map((img, idx) => {
      const override = timings?.find((t: { index: number }) => t.index === img.index)
      const duracion = override?.duracion ?? (img.finSeg > img.inicioSeg ? Math.round((img.finSeg - img.inicioSeg) * 10) / 10 : durBase)
      return {
        srcFile: path.join(imgDir, img.nombreArchivo!),
        zipName: `${String(idx + 1).padStart(2, '0')}.png`,
        inicioSeg: img.inicioSeg,
        duracion,
      }
    })

    const totalDur = shots.reduce((s, t) => s + t.duracion, 0)
    const safeName = project.nombre.replace(/[^a-z0-9_\- ]/gi, '_') || 'proyecto'

    // Build zip entries
    const files: Record<string, Uint8Array> = {}

    for (const s of shots) {
      if (fs.existsSync(s.srcFile)) {
        files[s.zipName] = new Uint8Array(fs.readFileSync(s.srcFile))
      }
    }

    if (fs.existsSync(audioPath)) {
      files['audio.mp3'] = new Uint8Array(fs.readFileSync(audioPath))
    }

    files[`${safeName}.fcpxml`] = strToU8(buildFCPXML(project.nombre, shots, totalDur))

    const segs = project.paso3?.transcriptSegments
    if (segs?.length) {
      files[`${safeName}.srt`] = strToU8(buildSRT(segs))
    }

    const zipped = zipSync(files, { level: 6 })

    return new NextResponse(zipped.buffer as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeName}_pack.zip"`,
        'Content-Length': String(zipped.length),
      },
    })
  } catch (e) {
    console.error('[project-zip]', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
