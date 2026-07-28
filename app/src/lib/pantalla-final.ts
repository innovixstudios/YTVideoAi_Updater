import path from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'
import ffmpeg from 'fluent-ffmpeg'
import { ffmpegBinPath, probeHasAudio } from './ffmpeg-utils'
import { readConfig, getPantallaFinalDir } from './storage'
import type { AspectRatio } from '@/types'

ffmpeg.setFfmpegPath(ffmpegBinPath)

function run(cmd: ffmpeg.FfmpegCommand): Promise<void> {
  return new Promise((resolve, reject) => {
    cmd.on('end', () => resolve()).on('error', e => reject(e)).run()
  })
}

/**
 * Appends the account's global end-screen (Configuración → Exportación) to an already-exported
 * video, in place — a no-op if none is configured. Shared by all three export pipelines
 * (Clásico, VEO S, Variable) so the feature works the same regardless of project mode.
 *
 * Implemented as a second, independent ffmpeg pass (build the end-screen as its own clip, then
 * concat + re-encode) rather than woven into each pipeline's own filter graph — each mode's
 * export already has a different resolution/audio-mix setup, and re-encoding the concat step
 * guarantees compatible streams regardless of the exact codec/profile settings upstream used.
 */
export async function appendPantallaFinal(userId: string, videoPath: string, aspectRatio: AspectRatio): Promise<void> {
  const config = await readConfig(userId)
  const pf = config.pantallaFinal
  if (!pf) return

  const pfPath = path.join(getPantallaFinalDir(userId), pf.nombreArchivo)
  if (!fs.existsSync(pfPath)) return

  const isVertical = aspectRatio === '9:16'
  const [w, h] = isVertical ? [1080, 1920] : [1920, 1080]
  const scaleFilter = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`

  const tmpDir = path.join(os.tmpdir(), `pantalla-final-${randomUUID()}`)
  fs.mkdirSync(tmpDir, { recursive: true })

  try {
    const segPath = path.join(tmpDir, 'segment.mp4')

    if (pf.esVideo) {
      const hasAudio = await probeHasAudio(pfPath)
      const cmd = ffmpeg().input(pfPath)
      if (hasAudio) {
        cmd.videoCodec('libx264').audioCodec('aac')
          .outputOptions(['-vf', scaleFilter, '-pix_fmt yuv420p', '-map', '0:v:0', '-map', '0:a:0'])
      } else {
        // No embedded audio track — add silence so the segment still has an audio stream to
        // concat against the main video's audio stream (concat demuxer needs matching streams).
        cmd.input('anullsrc=r=44100:cl=stereo').inputOptions(['-f lavfi'])
          .videoCodec('libx264').audioCodec('aac')
          .outputOptions(['-vf', scaleFilter, '-pix_fmt yuv420p', '-shortest', '-map', '0:v:0', '-map', '1:a:0'])
      }
      await run(cmd.output(segPath))
    } else {
      const dur = pf.duracionSegundos ?? 5
      await run(
        ffmpeg()
          .input(pfPath).inputOptions(['-loop 1'])
          .input('anullsrc=r=44100:cl=stereo').inputOptions(['-f lavfi'])
          .videoCodec('libx264').audioCodec('aac')
          .outputOptions(['-vf', scaleFilter, '-pix_fmt yuv420p', '-t', String(dur), '-map', '0:v:0', '-map', '1:a:0'])
          .output(segPath)
      )
    }

    const concatFile = path.join(tmpDir, 'concat.txt')
    fs.writeFileSync(concatFile, [videoPath, segPath].map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
    const finalTmp = path.join(tmpDir, 'final.mp4')
    await run(
      ffmpeg()
        .input(concatFile).inputOptions(['-f concat', '-safe 0'])
        .videoCodec('libx264').audioCodec('aac')
        .outputOptions(['-pix_fmt yuv420p'])
        .output(finalTmp)
    )
    fs.copyFileSync(finalTmp, videoPath)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}
