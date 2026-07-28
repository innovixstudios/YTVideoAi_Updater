import { readProject, writeProject, getProjectDir, getVeoSFragmentosDir, getVeoSVideosDir, getMusicaDir } from '@/lib/storage'
import { requireUser, hasFeature } from '@/lib/supabase/api-auth'
import { ffmpegBinPath, getAudioDuration, probeHasAudio, getVideoEncoder, extractVideoCover } from '@/lib/ffmpeg-utils'
import { appendPantallaFinal } from '@/lib/pantalla-final'
import { generateShortCandidates } from '@/lib/shorts'
import path from 'path'
import fs from 'fs'
import ffmpeg from 'fluent-ffmpeg'

ffmpeg.setFfmpegPath(ffmpegBinPath)

// Renders up to this many fragments' ffmpeg processes concurrently — fragments are independent
// until the final concat, so overlapping them cuts wall-clock export time roughly proportionally
// (CPU-bound, so kept modest instead of matching core count exactly).
const EXPORT_CONCURRENCY = 3

// Cancel button support — the client aborts the fetch, which fires req.signal's 'abort' below.
// killing the CURRENTLY running ffmpeg process(es) is what actually stops work in progress (just
// stopping the loop wouldn't touch a render already in flight). Tracked as a Set since multiple
// fragments now render concurrently. `cancelled` is checked between fragments so a kill-induced
// ffmpeg error is treated as an intentional stop, not a real failure.
function runWithCancel() {
  const currentCmds = new Set<ffmpeg.FfmpegCommand>()
  let cancelled = false
  function run(cmd: ffmpeg.FfmpegCommand, onProgress?: (percent: number) => void): Promise<void> {
    currentCmds.add(cmd)
    return new Promise((resolve, reject) => {
      // fluent-ffmpeg's first 'progress' tick per process has percent === undefined (it hasn't
      // parsed the input's duration yet) — mapping that to 0 used to send a real "0%" event, and
      // since this loop spins up a NEW ffmpeg process per fragment, every fragment's first tick
      // reset the bar to 0 before climbing back up (sawtooth across dozens of fragments). Just
      // skip ticks with no known percent instead of reporting a fake zero.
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

// Streams newline-delimited JSON progress events instead of a single JSON response — per-
// fragment mux progress plus which fragment is currently rendering, so the UI can show a real
// render progress bar instead of just a spinner.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  if (!hasFeature(user, 'video_export')) {
    return new Response(JSON.stringify({ error: 'Tu cuenta no tiene habilitada la exportación de video' }) + '\n', { status: 403 })
  }

  const { proyectoId } = await req.json()
  const project = readProject(user.id, proyectoId)
  if (!project?.continuidad?.fragmentos?.length) {
    return new Response(JSON.stringify({ error: 'No hay fragmentos' }) + '\n', { status: 400 })
  }

  const fragmentos = [...project.continuidad.fragmentos].sort((a, b) => a.index - b.index)
  const missing = fragmentos.filter(f => !f.videoImportado || !f.audioGenerado)
  if (missing.length) {
    return new Response(JSON.stringify({ error: `Faltan ${missing.length} fragmento(s) con video o audio (ej. #${missing[0].index})` }) + '\n', { status: 400 })
  }

  const videosDir = getVeoSVideosDir(user.id, proyectoId)
  const audioDir = getVeoSFragmentosDir(user.id, proyectoId)
  const renderDir = path.join(getProjectDir(user.id, proyectoId), 'veoS-continuidad', 'render')
  if (!fs.existsSync(renderDir)) fs.mkdirSync(renderDir, { recursive: true })

  const isVertical = project.aspectRatio === '9:16'
  const [w, h] = isVertical ? [1080, 1920] : [1920, 1080]
  const scaleFilter = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`

  // Voice = narration track per fragment. Recursos = the imported clip's OWN embedded audio
  // (only relevant when that fragment isn't muted and actually has an audio track — see
  // mixOriginalAudio below). Music is mixed in as a final pass over the whole concatenated
  // video, since per-fragment timing for a continuous background track doesn't make sense.
  const vozVolumen = project.audioMix?.vozVolumen ?? 1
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
          const audioPath = path.join(audioDir, frag.nombreArchivoAudio!)
          const segPath = path.join(renderDir, `seg-${String(frag.index).padStart(3, '0')}.mp4`)

          const isMuted = frag.muted ?? true
          const mixOriginalAudio = !isMuted && await probeHasAudio(videoPath)

          // Modo Variable fragments run 10-25s instead of a fixed ~8s, so an imported clip can
          // easily be shorter than the fragment it's filling — loop it (same idea as the
          // videoEsImagen still-image case below) so '-shortest' against the narration audio is
          // what actually determines the segment length, instead of silently cutting the
          // narration short to match a too-short clip.
          const videoDur = frag.videoEsImagen ? 0 : await getAudioDuration(videoPath)
          const needsLoop = !frag.videoEsImagen && videoDur > 0 && videoDur < frag.duracion - 0.1

          // Short fade in/out on every fragment's audio — without this, each cut between
          // imported clips pops in/out at full volume, which reads as a jarring audio splice
          // even when the video cut itself looks fine. Clamped so a very short fragment never
          // gets a fade longer than a quarter of its own duration (fade-in and fade-out would
          // otherwise overlap).
          const fadeDur = Math.min(0.15, frag.duracion / 4)
          const fadeOutStart = Math.max(0, frag.duracion - fadeDur)
          const fadeFilter = `afade=t=in:st=0:d=${fadeDur},afade=t=out:st=${fadeOutStart}:d=${fadeDur}`

          if (mixOriginalAudio) {
            const videoInput = ffmpeg().input(videoPath)
            if (needsLoop) videoInput.inputOptions(['-stream_loop -1'])
            await run(
              videoInput
                .input(audioPath)
                .complexFilter([
                  `[0:v]${scaleFilter}[vout]`,
                  `[0:a]volume=${recursosVolumen}[a0]`,
                  `[1:a]volume=${vozVolumen}[a1]`,
                  `[a0][a1]amix=inputs=2:duration=longest:dropout_transition=2,${fadeFilter}[aout]`,
                ])
                // frag.duracion (not '-shortest') is what actually bounds this segment's length —
                // a short narration line (a punch-line sentence, a couple seconds of speech) must
                // NOT truncate the imported clip down to match it. '-shortest' used to do exactly that.
                .outputOptions(['-map [vout]', '-map [aout]', '-pix_fmt yuv420p', '-t', String(frag.duracion)])
                .videoCodec(videoCodecName)
                .audioCodec('aac')
                .output(segPath)
            )
          } else {
            // A still image standing in for a missing video clip (see importar-video/route.ts)
            // has no duration of its own — loop it as input, then frag.duracion (not '-shortest')
            // bounds the segment so a short narration line doesn't cut it short either.
            const videoInput = ffmpeg().input(videoPath)
            if (frag.videoEsImagen) videoInput.inputOptions(['-loop 1'])
            else if (needsLoop) videoInput.inputOptions(['-stream_loop -1'])

            await run(
              videoInput
                .input(audioPath)
                .videoCodec(videoCodecName)
                .audioCodec('aac')
                .outputOptions(['-pix_fmt yuv420p', '-t', String(frag.duracion), '-vf', scaleFilter, '-af', `volume=${vozVolumen},${fadeFilter}`, '-map 0:v:0', '-map 1:a:0'])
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
          // Concat into a temp file first, then a second pass mixes in the background music
          // over the whole thing (video stream copied through untouched, only audio re-encoded).
          const concatOutput = path.join(renderDir, 'concat-output.mp4')
          await run(
            ffmpeg().input(concatFile).inputOptions(['-f concat', '-safe 0']).outputOptions(['-c copy']).output(concatOutput)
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
          await run(
            ffmpeg()
              .input(concatFile)
              .inputOptions(['-f concat', '-safe 0'])
              .outputOptions(['-c copy'])
              .output(outputFile)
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
