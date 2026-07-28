import path from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'
import ffmpeg from 'fluent-ffmpeg'
import { ffmpegBinPath, getAudioDuration } from './ffmpeg-utils'
import { appendPantallaFinal } from './pantalla-final'
import { getTextGen, textComplete } from './textgen'
import { extractJSON } from './gemini'
import { getProjectDir, getVeoSVideosDir, getTrailerDir, readConfig } from './storage'
import { getVeosData, getSegments, SHORT_SCALE_FILTER } from './shorts'
import type { Proyecto, Language } from '@/types'

ffmpeg.setFfmpegPath(ffmpegBinPath)

function run(cmd: ffmpeg.FfmpegCommand): Promise<void> {
  return new Promise((resolve, reject) => {
    cmd.on('end', () => resolve()).on('error', e => reject(e)).run()
  })
}

const langName: Record<Language, string> = { es: 'Spanish', en: 'English', pt: 'Portuguese' }

/** Asks the model to write a short hook/teaser narration (new voice, doesn't spoil the ending)
 *  and to pick a handful of existing — not necessarily consecutive — fragments/planos to use as
 *  muted backdrop footage behind it. Nothing is regenerated: only the narration text is new. */
export async function generateTrailerScript(project: Proyecto, userId: string): Promise<{ guion: string; segmentIndices: number[] }> {
  const segments = getSegments(project)
  if (!segments.length) throw new Error('El proyecto no tiene fragmentos o planos para analizar')

  const config = await readConfig(userId)
  const tg = getTextGen(config)
  if (!tg.apiKey) throw new Error(`No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key`)

  const l = langName[project.idioma]
  const segList = segments.map(s => `#${s.index} [${s.duracion.toFixed(1)}s]: ${s.text}`).join('\n')

  const prompt = `You are writing a teaser/trailer voiceover for a long-form video, in ${l}. Below is the full script split into numbered segments with their duration.

${segList}

Write a short, punchy trailer narration (aim for 15-60 seconds of spoken audio, roughly 30-110 words) that hooks curiosity and invites the viewer to watch the full video — build intrigue, tease the premise or the stakes, but do NOT reveal the ending or the key twist. End with a short line inviting them to watch the full video.

Also pick 4-8 of the segments listed above (by number, in the order they should appear) that would work best as silent backdrop footage behind this narration — the most visually striking or intriguing moments, not necessarily consecutive.

Return ONLY valid JSON (no markdown, no explanation): {"guion": "...", "segmentIndices": [<segment number>, ...]}`

  const res = await textComplete(tg, { prompt, maxTokens: 2048 })
  if (!res.text.trim()) throw new Error('El modelo no devolvió un guion')
  const parsed = JSON.parse(extractJSON(res.text)) as { guion: string; segmentIndices: number[] }

  const validIndices = new Set(segments.map(s => s.index))
  const segmentIndices = (parsed.segmentIndices ?? []).filter(i => validIndices.has(i))
  if (!parsed.guion?.trim() || !segmentIndices.length) throw new Error('El modelo no devolvió un guion válido — probá de nuevo')

  return { guion: parsed.guion.trim(), segmentIndices }
}

/** Builds the trailer video: concatenates the chosen backdrop segments (muted — the new
 *  narration is the only audio), loops that montage if the narration runs longer than the
 *  available footage, then muxes the narration in and appends the account's pantalla final. */
export async function exportTrailer(userId: string, project: Proyecto): Promise<string> {
  const trailer = project.trailer
  if (!trailer?.guion || !trailer.segmentIndices?.length) throw new Error('Generá el guion del trailer primero')
  if (!trailer.audioGenerado || !trailer.nombreArchivoAudio) throw new Error('Generá el audio de la narración primero')

  const proyectoId = project.id
  const trailerDir = getTrailerDir(userId, proyectoId)
  const tmpDir = path.join(os.tmpdir(), `trailer-${randomUUID()}`)
  fs.mkdirSync(tmpDir, { recursive: true })

  try {
    const narrationPath = path.join(trailerDir, trailer.nombreArchivoAudio)
    const veosData = getVeosData(project)
    // Trailers always render vertical (9:16), filling the frame without distorting the image —
    // same crop-fill treatment as Shorts, regardless of the source project's own aspect ratio.
    const scaleFilter = `${SHORT_SCALE_FILTER},fps=30`
    const segments: string[] = []

    if (veosData) {
      const byIndex = new Map(veosData.fragmentos.map(f => [f.index, f]))
      for (const idx of trailer.segmentIndices) {
        const frag = byIndex.get(idx)
        if (!frag?.videoImportado) continue
        const videoPath = path.join(getVeoSVideosDir(userId, proyectoId), frag.nombreArchivoVideo!)
        const segPath = path.join(tmpDir, `seg-${String(idx).padStart(3, '0')}.mp4`)
        const videoInput = ffmpeg().input(videoPath)
        if (frag.videoEsImagen) videoInput.inputOptions(['-loop 1'])
        await run(
          videoInput.videoCodec('libx264').outputOptions(['-an', '-pix_fmt yuv420p', '-vf', scaleFilter])
            .duration(frag.duracion).output(segPath)
        )
        segments.push(segPath)
      }
    } else {
      const shots = (project.paso2?.imagenesVisuales ?? [])
        .filter(s => trailer.segmentIndices!.includes(s.index) && s.imagenGenerada && s.nombreArchivo)
      const byIndex = new Map(shots.map(s => [s.index, s]))
      const imagenesDir = path.join(getProjectDir(userId, proyectoId), 'paso2', 'imagenes')
      for (const idx of trailer.segmentIndices) {
        const shot = byIndex.get(idx)
        if (!shot) continue
        const dur = Math.max(0.1, shot.finSeg - shot.inicioSeg)
        const segPath = path.join(tmpDir, `seg-${String(idx).padStart(3, '0')}.mp4`)
        await run(
          ffmpeg().input(path.join(imagenesDir, shot.nombreArchivo!)).inputOptions(['-loop 1'])
            .videoCodec('libx264').outputOptions(['-an', '-pix_fmt yuv420p', '-vf', scaleFilter])
            .duration(dur).output(segPath)
        )
        segments.push(segPath)
      }
    }

    if (!segments.length) throw new Error('Ninguno de los segmentos elegidos tiene video/imagen disponible todavía')

    const concatFile = path.join(tmpDir, 'concat.txt')
    fs.writeFileSync(concatFile, segments.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
    const montagePath = path.join(tmpDir, 'montage.mp4')
    // Re-encoding here (instead of -c copy) avoids a black-frame flash at cut points between
    // segments — same fix as Shorts' final concat.
    await run(
      ffmpeg().input(concatFile).inputOptions(['-f concat', '-safe 0'])
        .videoCodec('libx264').outputOptions(['-an', '-pix_fmt yuv420p']).output(montagePath)
    )

    const narrationDur = await getAudioDuration(narrationPath)
    const montageDur = await getAudioDuration(montagePath)

    const outputFile = path.join(trailerDir, 'trailer.mp4')
    const montageInput = ffmpeg().input(montagePath)
    if (montageDur < narrationDur) montageInput.inputOptions(['-stream_loop -1'])
    await run(
      montageInput.input(narrationPath)
        .outputOptions(['-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-shortest'])
        .output(outputFile)
    )

    await appendPantallaFinal(userId, outputFile, '9:16')
    return 'trailer.mp4'
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}
