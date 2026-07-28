import path from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'
import ffmpeg from 'fluent-ffmpeg'
import { ffmpegBinPath, probeHasAudio, getAudioDuration } from './ffmpeg-utils'
import { appendPantallaFinal } from './pantalla-final'
import { getTextGen, textComplete } from './textgen'
import { extractJSON } from './gemini'
import { getProjectDir, getVeoSVideosDir, getVeoSFragmentosDir, getShortsDir, readConfig } from './storage'
import type { Proyecto, ShortCandidato, Language, VeoSData } from '@/types'

ffmpeg.setFfmpegPath(ffmpegBinPath)

function run(cmd: ffmpeg.FfmpegCommand): Promise<void> {
  return new Promise((resolve, reject) => {
    cmd.on('end', () => resolve()).on('error', e => reject(e)).run()
  })
}

const langName: Record<Language, string> = { es: 'Spanish', en: 'English', pt: 'Portuguese' }

export interface AnalyzableSegment { index: number; text: string; duracion: number }

export function getVeosData(project: Proyecto): VeoSData | undefined {
  return project.modo === 'veoS' ? project.veoS
    : project.modo === 'variable' ? project.veoSVariable
      : project.modo === 'continuidad' ? project.continuidad
        : project.modo === 'drama' ? project.drama
          : undefined
}

export function getSegments(project: Proyecto): AnalyzableSegment[] {
  const veosData = getVeosData(project)
  if (veosData) return veosData.fragmentos.map(f => ({ index: f.index, text: f.linea, duracion: f.duracion }))
  return (project.paso2?.imagenesVisuales ?? []).map(s => ({
    index: s.index, text: s.linea ?? s.descripcion, duracion: Math.max(0.1, s.finSeg - s.inicioSeg),
  }))
}

/** Asks the model to pick `count` "best hook" ranges of EXISTING consecutive fragments/planos —
 *  nothing is regenerated or re-cut, only a subset selected. */
export async function generateShortCandidates(project: Proyecto, userId: string, count = 3): Promise<ShortCandidato[]> {
  const segments = getSegments(project)
  if (!segments.length) throw new Error('El proyecto no tiene fragmentos o planos para analizar')

  const config = await readConfig(userId)
  const tg = getTextGen(config)
  if (!tg.apiKey) throw new Error(`No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key`)

  const l = langName[project.idioma]
  const segList = segments.map(s => `#${s.index} [${s.duracion.toFixed(1)}s]: ${s.text}`).join('\n')

  const prompt = `You are a viral shorts/reels editor. Below is the full script of a long-form video, split into numbered segments with their duration, in ${l}.

${segList}

Identify the ${count} BEST possible short/reel clips (aim for 20-60 seconds each) made of CONSECUTIVE existing segments — pick the strongest hooks, the most surprising reveals, or the most emotionally intense moments: things that would make someone want to watch the full video. Prefer non-overlapping ranges spread across the video rather than picking the same moment twice. Do NOT invent new text or content — only select ranges of the segments listed above, by their number.

Return ONLY a valid JSON array (no markdown, no explanation):
[{"startIndex": <first segment number>, "endIndex": <last segment number>, "titulo": "short punchy title for this clip", "razon": "one sentence on why this works as a hook"}]`

  const res = await textComplete(tg, { prompt, maxTokens: 2048 })
  if (!res.text.trim()) throw new Error('El modelo no devolvió candidatos')
  const parsed = JSON.parse(extractJSON(res.text)) as { startIndex: number; endIndex: number; titulo: string; razon: string }[]

  const validIndices = new Set(segments.map(s => s.index))
  const candidatos: ShortCandidato[] = parsed
    .filter(c => validIndices.has(c.startIndex) && validIndices.has(c.endIndex) && c.startIndex <= c.endIndex)
    .map(c => ({ id: randomUUID(), startIndex: c.startIndex, endIndex: c.endIndex, titulo: c.titulo, razon: c.razon, exportado: false }))

  if (!candidatos.length) throw new Error('El modelo no devolvió rangos válidos — probá analizar de nuevo')
  return candidatos
}

// Shorts always render 9:16 regardless of the source project's own aspect ratio — fills the
// vertical frame (crop, not pad) since that's how shorts/reels actually look, unlike the main
// export's letterboxed scale+pad (which preserves the whole frame instead of filling it).
export const SHORT_W = 1080
export const SHORT_H = 1920
export const SHORT_SCALE_FILTER = `scale=${SHORT_W}:${SHORT_H}:force_original_aspect_ratio=increase,crop=${SHORT_W}:${SHORT_H}`

/** Builds the actual short video file from an already-picked candidato — concatenates existing
 *  fragment clips (VEO S family) or existing plano images + a trim of the continuous narration
 *  track (Clásico), then appends the account's pantalla final. Nothing is re-cut or
 *  re-transcribed — only assembly of what's already on disk. */
export async function exportShort(userId: string, project: Proyecto, candidato: ShortCandidato): Promise<string> {
  const proyectoId = project.id
  const shortsDir = getShortsDir(userId, proyectoId)
  const tmpDir = path.join(os.tmpdir(), `short-${randomUUID()}`)
  fs.mkdirSync(tmpDir, { recursive: true })

  try {
    const outputFile = path.join(shortsDir, `short-${candidato.id}.mp4`)
    const veosData = getVeosData(project)

    if (veosData) {
      const fragmentos = veosData.fragmentos
        .filter(f => f.index >= candidato.startIndex && f.index <= candidato.endIndex)
        .sort((a, b) => a.index - b.index)
      if (!fragmentos.length) throw new Error('No se encontraron fragmentos para este rango')
      const missing = fragmentos.filter(f => !f.videoImportado || !f.audioGenerado)
      if (missing.length) throw new Error(`Fragmento #${missing[0].index} no tiene video o audio generado todavía`)

      const videosDir = getVeoSVideosDir(userId, proyectoId)
      const audioDir = getVeoSFragmentosDir(userId, proyectoId)
      const segments: string[] = []

      for (const frag of fragmentos) {
        const videoPath = path.join(videosDir, frag.nombreArchivoVideo!)
        const audioPath = path.join(audioDir, frag.nombreArchivoAudio!)
        const segPath = path.join(tmpDir, `seg-${String(frag.index).padStart(3, '0')}.mp4`)
        const isMuted = frag.muted ?? true
        const mixOriginalAudio = !isMuted && await probeHasAudio(videoPath)

        // The narration audio is what actually drives how long this segment plays — an imported
        // clip shorter than its fragment's real (script-driven) duration must loop instead of
        // leaving the tail of the narration playing over a frozen last frame / cutting it short.
        const videoDur = frag.videoEsImagen ? 0 : await getAudioDuration(videoPath)
        const needsLoop = !frag.videoEsImagen && videoDur > 0 && videoDur < frag.duracion - 0.1

        if (mixOriginalAudio) {
          const videoInput = ffmpeg().input(videoPath)
          if (needsLoop) videoInput.inputOptions(['-stream_loop -1'])
          await run(
            videoInput.input(audioPath)
              .complexFilter([
                `[0:v]${SHORT_SCALE_FILTER},fps=30[vout]`,
                '[0:a]volume=1[a0]', '[1:a]volume=1[a1]',
                '[a0][a1]amix=inputs=2:duration=longest:dropout_transition=2[aout]',
              ])
              .outputOptions(['-map [vout]', '-map [aout]', '-pix_fmt yuv420p', '-shortest'])
              .videoCodec('libx264').audioCodec('aac')
              .output(segPath)
          )
        } else {
          const videoInput = ffmpeg().input(videoPath)
          if (frag.videoEsImagen) videoInput.inputOptions(['-loop 1'])
          else if (needsLoop) videoInput.inputOptions(['-stream_loop -1'])
          await run(
            videoInput.input(audioPath)
              .videoCodec('libx264').audioCodec('aac')
              .outputOptions(['-pix_fmt yuv420p', '-shortest', '-vf', `${SHORT_SCALE_FILTER},fps=30`, '-map', '0:v:0', '-map', '1:a:0'])
              .output(segPath)
          )
        }
        segments.push(segPath)
      }

      const concatFile = path.join(tmpDir, 'concat.txt')
      fs.writeFileSync(concatFile, segments.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
      // Re-encoding here (instead of -c copy) avoids the brief black-frame flash that stream
      // copy can produce at cut points between segments rendered by two different code paths
      // above (complexFilter vs. plain -vf) — their encoder timestamps aren't guaranteed to
      // line up exactly, and concat's stream copy has no way to smooth that over.
      await run(
        ffmpeg().input(concatFile).inputOptions(['-f concat', '-safe 0'])
          .videoCodec('libx264').audioCodec('aac')
          .outputOptions(['-pix_fmt yuv420p'])
          .output(outputFile)
      )
    } else {
      // Clásico: images + a trim of the shared continuous narration track (no per-plano audio).
      const shots = (project.paso2?.imagenesVisuales ?? [])
        .filter(s => s.index >= candidato.startIndex && s.index <= candidato.endIndex && s.imagenGenerada && s.nombreArchivo)
        .sort((a, b) => a.index - b.index)
      if (!shots.length) throw new Error('No se encontraron planos generados para este rango')
      if (!project.paso3?.audioGenerado || !project.paso3.nombreArchivo) throw new Error('No hay audio generado para este proyecto')

      const projectDir = getProjectDir(userId, proyectoId)
      const imagenesDir = path.join(projectDir, 'paso2', 'imagenes')
      const audioFile = path.join(projectDir, 'paso3', project.paso3.nombreArchivo)

      const inicioSeg = shots[0].inicioSeg
      const finSeg = shots[shots.length - 1].finSeg
      const audioTrimmed = path.join(tmpDir, 'audio-trim.mp3')
      await run(
        ffmpeg().input(audioFile).setStartTime(inicioSeg).setDuration(Math.max(0.1, finSeg - inicioSeg))
          .audioCodec('libmp3lame').output(audioTrimmed)
      )

      const concatFile = path.join(tmpDir, 'concat.txt')
      const lines: string[] = []
      for (const shot of shots) {
        const p = path.join(imagenesDir, shot.nombreArchivo!).replace(/\\/g, '/')
        lines.push(`file '${p}'`)
        lines.push(`duration ${Math.max(0.1, shot.finSeg - shot.inicioSeg)}`)
      }
      lines.push(`file '${path.join(imagenesDir, shots[shots.length - 1].nombreArchivo!).replace(/\\/g, '/')}'`)
      fs.writeFileSync(concatFile, lines.join('\n'))

      await run(
        ffmpeg().input(concatFile).inputOptions(['-f concat', '-safe 0']).input(audioTrimmed)
          .videoCodec('libx264').audioCodec('aac')
          .outputOptions(['-map', '0:v', '-map', '1:a', '-vf', SHORT_SCALE_FILTER, '-pix_fmt yuv420p', '-shortest'])
          .output(outputFile)
      )
    }

    await appendPantallaFinal(userId, outputFile, '9:16')
    return `short-${candidato.id}.mp4`
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}
