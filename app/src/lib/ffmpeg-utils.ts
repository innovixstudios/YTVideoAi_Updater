import path from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'
import { spawn } from 'child_process'

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _ffmpegRaw: string = require('ffmpeg-static')
// ffmpeg-static returns \ROOT\... on some Windows setups — resolve from package dir instead
export const ffmpegBinPath: string = _ffmpegRaw.startsWith('\\ROOT\\')
  ? path.join(path.dirname(require.resolve('ffmpeg-static/package.json')), process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  : _ffmpegRaw

// No ffprobe binary is bundled — ffmpeg itself prints "Duration: HH:MM:SS.cc" to stderr when
// given a file via -i, even with no output specified, so we can probe with just the ffmpeg binary.
export function getAudioDuration(filePath: string): Promise<number> {
  return new Promise(resolve => {
    try {
      const proc = spawn(ffmpegBinPath, ['-i', filePath])
      let stderr = ''
      proc.stderr.on('data', d => { stderr += d.toString() })
      proc.on('close', () => {
        const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
        if (!m) { resolve(0); return }
        const hours = parseInt(m[1], 10)
        const minutes = parseInt(m[2], 10)
        const seconds = parseFloat(m[3])
        resolve(hours * 3600 + minutes * 60 + seconds)
      })
      proc.on('error', () => resolve(0))
    } catch { resolve(0) }
  })
}

// Piper/Kokoro synthesize WAV, but the rest of the audio pipeline (saveAudio, waveform
// decode, ffmpeg export mixing) assumes MP3 — transcode right after synthesis so nothing
// downstream needs to know the narration came from a local engine instead of ElevenLabs/Edge.
export function wavToMp3(wavPath: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const mp3Path = path.join(os.tmpdir(), `tts-${randomUUID()}.mp3`)
    const proc = spawn(ffmpegBinPath, ['-i', wavPath, '-codec:a', 'libmp3lame', '-qscale:a', '2', '-y', mp3Path])
    let stderr = ''
    proc.stderr.on('data', d => { stderr += d.toString() })
    proc.on('error', reject)
    proc.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg (wav→mp3) falló: ${stderr.slice(0, 300)}`))
      try {
        const buf = fs.readFileSync(mp3Path)
        fs.unlink(mp3Path, () => {})
        resolve(buf)
      } catch (e) { reject(e) }
    })
  })
}

// No ffprobe binary is bundled — probe for an audio stream by asking ffmpeg to describe the
// file (it always logs stream info to stderr even with no output specified) and pattern-match.
// Shared by veos/exportar, veos-variable/exportar, and pantalla-final.ts.
export function probeHasAudio(filePath: string): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const proc = spawn(ffmpegBinPath, ['-i', filePath])
      let stderr = ''
      proc.stderr.on('data', d => { stderr += d.toString() })
      proc.on('close', () => resolve(/Stream #\d+:\d+.*Audio:/.test(stderr)))
      proc.on('error', () => resolve(false))
    } catch { resolve(false) }
  })
}

// fluent-ffmpeg's own `progress.percent` is unreliable for concat-demuxer inputs (duration
// isn't always known upfront) — computing from the timemark against our own known total
// duration is far more consistent.
export function parseTimemark(timemark: string): number {
  const m = timemark.match(/(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) return 0
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3])
}

// Encodes a throwaway 1-frame clip with the given codec — listing it under `ffmpeg -encoders`
// only means it was compiled in, not that the hardware/driver behind it actually works on this
// machine (e.g. h264_nvenc lists fine with no NVIDIA GPU present, then fails on first real use).
function testEncoder(codec: string): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const proc = spawn(ffmpegBinPath, [
        '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=0.1',
        '-frames:v', '1', '-c:v', codec, '-f', 'null', '-',
      ])
      proc.on('close', code => resolve(code === 0))
      proc.on('error', () => resolve(false))
    } catch { resolve(false) }
  })
}

// Grabs one frame near the start of an exported video to use as its dashboard cover — VEO S/
// Variable/Continuidad/Drama projects have no paso2 images to fall back on like Clásico does,
// so without this they'd show a plain gradient placeholder forever. Best-effort: a failure here
// (corrupt file, codec ffmpeg can't decode a still from, etc.) just means no cover, never a
// failed export.
export function extractVideoCover(videoPath: string, outputPath: string): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const proc = spawn(ffmpegBinPath, [
        '-y', '-ss', '00:00:01', '-i', videoPath, '-frames:v', '1', '-q:v', '3', outputPath,
      ])
      proc.on('close', code => resolve(code === 0 && fs.existsSync(outputPath)))
      proc.on('error', () => resolve(false))
    } catch { resolve(false) }
  })
}

// Puts two PNGs side by side (left, right) into one horizontal image, both scaled to the same
// height first (ffmpeg's hstack requires equal heights) — used to build character reference
// sheets from two SEPARATE, simple single-subject image-gen calls instead of trusting one model
// call to obey a two-panel composition instruction (it kept ignoring that and rendering a full
// scene instead). Guarantees the LEFT/RIGHT layout in code; each individual generated image still
// needs its own prompt to actually deliver a plain white background, but "one isolated subject,
// white background" is a far more reliable single-constraint ask than a two-panel composite.
export function compositeSideBySide(leftPngPath: string, rightPngPath: string, outputPath: string, height = 1024): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBinPath, [
      '-y',
      '-i', leftPngPath, '-i', rightPngPath,
      '-filter_complex',
      `[0:v]scale=-2:${height}[l];[1:v]scale=-2:${height}[r];[l][r]hstack=inputs=2`,
      outputPath,
    ])
    let stderr = ''
    proc.stderr.on('data', d => { stderr += d.toString() })
    proc.on('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg hstack falló: ${stderr.slice(-500)}`)))
    proc.on('error', reject)
  })
}

let encoderPromise: Promise<string> | null = null
// Picks the fastest H.264 encoder this machine can actually use. Checked once per process and
// cached — every export route calls this instead of hardcoding 'libx264', so exports get the
// GPU speedup automatically when available and fall back silently when it's not.
export function getVideoEncoder(): Promise<string> {
  if (!encoderPromise) {
    encoderPromise = (async () => {
      for (const codec of ['h264_nvenc', 'h264_qsv', 'h264_amf']) {
        if (await testEncoder(codec)) return codec
      }
      return 'libx264'
    })()
  }
  return encoderPromise
}
