import { readProject, writeProject, getProjectDir, getVeoSVideosDir, getMusicaDir } from '@/lib/storage'
import { requireUser, hasFeature } from '@/lib/supabase/api-auth'
import { ffmpegBinPath, getVideoEncoder, extractVideoCover } from '@/lib/ffmpeg-utils'
import { appendPantallaFinal } from '@/lib/pantalla-final'
import { generateShortCandidates } from '@/lib/shorts'
import path from 'path'
import fs from 'fs'
import ffmpeg from 'fluent-ffmpeg'

ffmpeg.setFfmpegPath(ffmpegBinPath)

// Renders up to this many planos' ffmpeg processes concurrently — they're independent until
// the final concat, so overlapping them cuts wall-clock export time roughly proportionally
// (CPU-bound, so kept modest instead of matching core count exactly).
const EXPORT_CONCURRENCY = 3

// Cancel button support — the client aborts the fetch, which fires req.signal's 'abort' below.
// killing the CURRENTLY running ffmpeg process(es) is what actually stops work in progress.
// Tracked as a Set since multiple planos now render concurrently.
function runWithCancel() {
  const currentCmds = new Set<ffmpeg.FfmpegCommand>()
  let cancelled = false
  function run(cmd: ffmpeg.FfmpegCommand, onProgress?: (percent: number) => void): Promise<void> {
    currentCmds.add(cmd)
    return new Promise((resolve, reject) => {
      if (onProgress) cmd.on('progress', p => { if (typeof p.percent === 'number') onProgress(p.percent) })
      cmd.on('end', () => { currentCmds.delete(cmd); resolve() }).on('error', e => { currentCmds.delete(cmd); reject(e) }).run()
    })
  }
  return {
    run,
    cancel: () => { cancelled = true; for (const c of currentCmds) c.kill('SIGKILL') },
    isCancelled: () => cancelled,
  }
}

// Drama has no separate narration track — Veo 3.1 already baked the voice performance into each
// imported clip, so exporting is just scale + concat + keep each clip's own embedded audio
// (unlike the other VEO S-family exports, which always mux a per-fragment narration file in).
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  if (!hasFeature(user, 'video_export')) {
    return new Response(JSON.stringify({ error: 'Tu cuenta no tiene habilitada la exportación de video' }) + '\n', { status: 403 })
  }

  const { proyectoId } = await req.json()
  const project = readProject(user.id, proyectoId)
  if (!project?.drama?.fragmentos?.length) {
    return new Response(JSON.stringify({ error: 'No hay fragmentos' }) + '\n', { status: 400 })
  }

  const fragmentos = [...project.drama.fragmentos].sort((a, b) => a.index - b.index)
  const missing = fragmentos.filter(f => !f.videoImportado)
  if (missing.length) {
    return new Response(JSON.stringify({ error: `Faltan ${missing.length} plano(s) sin video importado (ej. #${missing[0].index})` }) + '\n', { status: 400 })
  }

  const videosDir = getVeoSVideosDir(user.id, proyectoId)
  const renderDir = path.join(getProjectDir(user.id, proyectoId), 'drama', 'render')
  if (!fs.existsSync(renderDir)) fs.mkdirSync(renderDir, { recursive: true })

  const isVertical = project.aspectRatio === '9:16'
  const [w, h] = isVertical ? [1080, 1920] : [1920, 1080]
  const scaleFilter = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`

  const recursosVolumen = project.audioMix?.recursosVolumen ?? 1
  const musica = (project.audioMix?.musica ?? []).filter(t => t.volumen > 0)

  const encoder = new TextEncoder()
  const { run, cancel, isCancelled } = runWithCancel()
  req.signal.addEventListener('abort', cancel)

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: object) => controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'))
      try {
        const total = fragmentos.length
        const videoCodecName = await getVideoEncoder()
        const segments: string[] = new Array(total)
        let doneCount = 0

        async function renderFragment(i: number) {
          if (isCancelled()) return
          const frag = fragmentos[i]

          const videoPath = path.join(videosDir, frag.nombreArchivoVideo!)
          const segPath = path.join(renderDir, `seg-${String(frag.index).padStart(3, '0')}.mp4`)

          const videoInput = ffmpeg().input(videoPath)
          if (frag.videoEsImagen) videoInput.inputOptions(['-loop 1'])

          if (frag.videoEsImagen) {
            // A still image standing in for a missing clip has no audio/duration of its own —
            // hold it for the fragment's fixed 8s with silence, same treatment as other modes.
            await run(
              videoInput.inputOptions(['-f', 'lavfi']).input('anullsrc=r=44100:cl=stereo')
                .videoCodec(videoCodecName).audioCodec('aac')
                .outputOptions(['-t', String(frag.duracion), '-pix_fmt', 'yuv420p', '-vf', scaleFilter, '-shortest', '-map', '0:v:0', '-map', '1:a:0'])
                .output(segPath)
            )
          } else {
            await run(
              videoInput
                .videoCodec(videoCodecName).audioCodec('aac')
                .outputOptions(['-pix_fmt', 'yuv420p', '-vf', scaleFilter, '-af', `volume=${recursosVolumen}`])
                .output(segPath)
            )
          }
          segments[i] = segPath
          doneCount++
          send({ type: 'progress', percent: Math.round((doneCount / total) * 99), fragment: doneCount, totalFragments: total })
        }

        let nextIdx = 0
        async function worker() {
          while (!isCancelled()) {
            const i = nextIdx++
            if (i >= total) return
            await renderFragment(i)
          }
        }
        await Promise.all(Array.from({ length: Math.min(EXPORT_CONCURRENCY, total) }, () => worker()))
        if (isCancelled()) { send({ type: 'cancelled' }); controller.close(); return }

        send({ type: 'progress', percent: 99, fragment: total, totalFragments: total })

        const concatFile = path.join(renderDir, 'concat.txt')
        fs.writeFileSync(concatFile, segments.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'))

        const outputDir = path.join(getProjectDir(user.id, proyectoId), 'paso4')
        if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true })
        const outputFile = path.join(outputDir, 'video.mp4')

        if (musica.length) {
          const concatOutput = path.join(renderDir, 'concat-output.mp4')
          await run(
            ffmpeg().input(concatFile).inputOptions(['-f concat', '-safe 0'])
              .videoCodec(videoCodecName).audioCodec('aac').outputOptions(['-pix_fmt yuv420p']).output(concatOutput)
          )

          const musicaDir = getMusicaDir(user.id, proyectoId)
          const totalDuration = fragmentos.reduce((s, f) => s + f.duracion, 0)
          const cmd = ffmpeg().input(concatOutput)
          for (const track of musica) cmd.input(path.join(musicaDir, track.nombreArchivo))

          const filterParts = ['[0:a]anull[va]']
          const audioLabels = ['[va]']
          musica.forEach((track, i) => {
            const inputIdx = 1 + i
            filterParts.push(`[${inputIdx}:a]aloop=loop=-1:size=2000000000,atrim=0:${totalDuration},asetpts=PTS-STARTPTS,volume=${track.volumen}[m${i}]`)
            audioLabels.push(`[m${i}]`)
          })
          filterParts.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=2[aout]`)

          await run(
            cmd.complexFilter(filterParts)
              .outputOptions(['-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-shortest'])
              .output(outputFile)
          )
          fs.unlinkSync(concatOutput)
        } else {
          // Re-encoding here (instead of -c copy) avoids a black-frame flash at cut points
          // between clips — same fix already applied to Shorts/Trailer.
          await run(
            ffmpeg().input(concatFile).inputOptions(['-f concat', '-safe 0'])
              .videoCodec(videoCodecName).audioCodec('aac').outputOptions(['-pix_fmt yuv420p']).output(outputFile)
          )
        }
        fs.unlinkSync(concatFile)

        send({ type: 'progress', percent: 99, fragment: total, totalFragments: total })
        await appendPantallaFinal(user.id, outputFile, project.aspectRatio)
        await extractVideoCover(outputFile, path.join(outputDir, 'cover.jpg'))

        project.paso4 = { ...project.paso4, videoGenerado: true, nombreArchivo: 'video.mp4' }
        project.status = 'completado'

        try {
          project.shortsCandidatos = await generateShortCandidates(project, user.id)
        } catch { /* analyzed on-demand instead */ }

        writeProject(user.id, project)

        send({ type: 'done', filename: 'video.mp4' })
      } catch (e) {
        send(isCancelled() ? { type: 'cancelled' } : { type: 'error', error: String(e) })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } })
}
