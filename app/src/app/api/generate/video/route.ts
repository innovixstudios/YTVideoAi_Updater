import { readProject, writeProject, getProjectDir, getMusicaDir } from '@/lib/storage'
import { requireUser, hasFeature } from '@/lib/supabase/api-auth'
import { ffmpegBinPath, parseTimemark, getVideoEncoder, extractVideoCover } from '@/lib/ffmpeg-utils'
import { appendPantallaFinal } from '@/lib/pantalla-final'
import { generateShortCandidates } from '@/lib/shorts'
import path from 'path'
import fs from 'fs'
import ffmpeg from 'fluent-ffmpeg'

ffmpeg.setFfmpegPath(ffmpegBinPath)

// Streams newline-delimited JSON progress events instead of a single JSON response, so the
// UI can show a real render progress bar instead of just a spinner.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  if (!hasFeature(user, 'video_export')) {
    return new Response(JSON.stringify({ error: 'Tu cuenta no tiene habilitada la exportación de video' }) + '\n', { status: 403 })
  }

  const { proyectoId, timings, clips } = await req.json()
  // clips: optional ordered array of { src:'image'|'recurso', filename, duracion } (editor timeline)
  // timings: legacy optional array of { index, duracion } overrides

  const project = readProject(user.id, proyectoId)
  if (!project?.paso2?.imagenesVisuales?.length) {
    return new Response(JSON.stringify({ error: 'No hay imágenes generadas' }) + '\n', { status: 400 })
  }
  if (!project.paso3?.audioGenerado) {
    return new Response(JSON.stringify({ error: 'No hay audio generado' }) + '\n', { status: 400 })
  }

  const projectDir = getProjectDir(user.id, proyectoId)
  const imagenesDir = path.join(projectDir, 'paso2', 'imagenes')
  const recursosDir = path.join(projectDir, 'recursos')
  const audioFile = path.join(projectDir, 'paso3', project.paso3.nombreArchivo ?? 'audio.mp3')
  const outputDir = path.join(projectDir, 'paso4')
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true })

  const outputFile = path.join(outputDir, 'video.mp4')

  type RenderItem = { path: string; duracion: number }
  let renderList: RenderItem[] = []

  if (Array.isArray(clips) && clips.length) {
    const defaultDur = project.paso2.duracionPorImagen
    for (const c of clips) {
      const dir = c.src === 'recurso' ? recursosDir : imagenesDir
      const p = path.join(dir, path.basename(c.filename))
      if (!fs.existsSync(p)) continue
      renderList.push({ path: p, duracion: c.duracion ?? defaultDur })
    }
  } else {
    const imagenes = project.paso2.imagenesVisuales
      .filter(img => img.imagenGenerada && img.nombreArchivo)
      .sort((a, b) => a.index - b.index)
    const timingMap: Record<number, number> = {}
    if (timings) for (const t of timings) timingMap[t.index] = t.duracion
    renderList = imagenes.map(img => ({
      path: path.join(imagenesDir, img.nombreArchivo!),
      duracion: timingMap[img.index] ?? project.paso2!.duracionPorImagen,
    }))
  }

  if (!renderList.length) {
    return new Response(JSON.stringify({ error: 'Ninguna imagen disponible para exportar' }) + '\n', { status: 400 })
  }

  const totalDuration = renderList.reduce((s, i) => s + i.duracion, 0)

  const concatFile = path.join(outputDir, 'concat.txt')
  const lines: string[] = []
  for (const item of renderList) {
    lines.push(`file '${item.path.replace(/\\/g, '/')}'`)
    lines.push(`duration ${item.duracion}`)
  }
  lines.push(`file '${renderList[renderList.length - 1].path.replace(/\\/g, '/')}'`)
  fs.writeFileSync(concatFile, lines.join('\n'))

  // Audio mix: narration (volume-adjustable) + any number of background music tracks (looped/
  // trimmed to the video's length, each with their own volume), mixed down to one output track.
  const vozVolumen = project.audioMix?.vozVolumen ?? 1
  const musica = (project.audioMix?.musica ?? []).filter(t => t.volumen > 0)
  const musicaDir = musica.length ? getMusicaDir(user.id, proyectoId) : null

  const encoder = new TextEncoder()
  let currentCmd: ffmpeg.FfmpegCommand | null = null
  let cancelled = false
  req.signal.addEventListener('abort', () => { cancelled = true; currentCmd?.kill('SIGKILL') })

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: object) => controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'))
      try {
        send({ type: 'progress', percent: 0 })

        const videoCodecName = await getVideoEncoder()
        const cmd = ffmpeg()
          .input(concatFile)
          .inputOptions(['-f concat', '-safe 0'])
          .input(audioFile) // input 1 = narration

        for (const track of musica) {
          cmd.input(path.join(musicaDir!, track.nombreArchivo))
        }

        const filterParts = [
          `[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2[vout]`,
          `[1:a]volume=${vozVolumen}[va]`,
        ]
        const audioLabels = ['[va]']
        musica.forEach((track, i) => {
          const inputIdx = 2 + i
          filterParts.push(`[${inputIdx}:a]aloop=loop=-1:size=2000000000,atrim=0:${totalDuration},asetpts=PTS-STARTPTS,volume=${track.volumen}[m${i}]`)
          audioLabels.push(`[m${i}]`)
        })
        if (audioLabels.length > 1) {
          filterParts.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=2[aout]`)
        } else {
          filterParts.push(`[va]anull[aout]`)
        }

        cmd.complexFilter(filterParts)
        cmd
          .videoCodec(videoCodecName)
          .audioCodec('aac')
          .outputOptions([
            '-map', '[vout]', '-map', '[aout]',
            '-pix_fmt yuv420p',
            '-movflags +faststart',
            '-shortest',
          ])
          .output(outputFile)

        currentCmd = cmd
        await new Promise<void>((resolve, reject) => {
          cmd
            .on('progress', p => {
              const sec = parseTimemark(p.timemark ?? '')
              const percent = totalDuration > 0 ? Math.min(99, Math.round((sec / totalDuration) * 100)) : 0
              send({ type: 'progress', percent })
            })
            .on('end', () => { currentCmd = null; resolve() })
            .on('error', e => { currentCmd = null; reject(e) })
            .run()
        })
        fs.unlinkSync(concatFile)

        send({ type: 'progress', percent: 99 })
        await appendPantallaFinal(user.id, outputFile, project.aspectRatio)
        await extractVideoCover(outputFile, path.join(outputDir, 'cover.jpg'))

        project.paso4 = { ...project.paso4, videoGenerado: true, nombreArchivo: 'video.mp4' }
        project.status = 'completado'

        // Best-effort — a failure here (e.g. no API key) shouldn't fail an otherwise-successful
        // export. Projects that don't get candidates this way can still hit "Analizar" manually
        // from the Shorts step.
        try {
          project.shortsCandidatos = await generateShortCandidates(project, user.id)
        } catch { /* analyzed on-demand instead */ }

        writeProject(user.id, project)

        send({ type: 'done', filename: 'video.mp4' })
      } catch (e) {
        send(cancelled ? { type: 'cancelled' } : { type: 'error', error: String(e) })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } })
}
