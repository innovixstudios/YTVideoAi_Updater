import path from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { pipeline } from 'stream/promises'
import bz2 from 'unbzip2-stream'
import * as tar from 'tar'
import { getSherpaSttDir } from './storage'
import { downloadFileWithProgress } from './download-utils'
import { ffmpegBinPath } from './ffmpeg-utils'
import { mergeWhisperChunksToSegments } from './whisper-merge'
import type { TranscriptSegment } from './transcript-align'

const execFileAsync = promisify(execFile)

// Fully-local, offline speech-to-text — added as an alternative to the old server-side Whisper
// path (transformers.js), which turned out unreliable (slow/inconsistent) in practice. This uses
// the same sherpa-onnx-node native addon already bundled for local TTS, just pointed at an ASR
// model instead of a voice model — so no new native-binary risk (the exact problem that made us
// drop the old Piper .exe integration).
//
// Model: NeMo FastConformer transducer, multilingual (be/de/en/es/fr/hr/it/pl/ru/uk) — picked
// because it's one of the few offline sherpa-onnx ASR models that (a) covers Spanish, and
// (b) actually emits per-token timestamps (verified live: Whisper-based offline models in
// sherpa-onnx return an empty timestamps array, transducer models don't).
const MODEL_ID = 'sherpa-onnx-nemo-fast-conformer-transducer-be-de-en-es-fr-hr-it-pl-ru-uk-20k'
const MODEL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${MODEL_ID}.tar.bz2`

// sherpa-onnx-node has no .d.ts — TS's structural inference over its plain-JS re-export chain
// is unreliable (some exports resolve fine, others report "does not exist" for reasons that
// trace back to a dynamically-`require`d native .node addon with no real declared shape). A
// small hand-written interface for just what's used here sidesteps that instead of fighting it.
interface SherpaOnnxModule {
  OfflineRecognizer: new (config: {
    modelConfig: { transducer: { encoder: string; decoder: string; joiner: string }; tokens: string; numThreads: number; provider: string }
    decodingMethod: string
  }) => {
    createStream(): { acceptWaveform(obj: { samples: Float32Array; sampleRate: number }): void }
    decode(stream: unknown): void
    getResult(stream: unknown): { text: string; tokens: string[]; timestamps: number[] }
  }
  readWave(filename: string): { samples: Float32Array; sampleRate: number }
}
let sherpaModule: SherpaOnnxModule | null = null

// Same eval('require') trick as sherpa-tts.ts — Turbopack rewrites a literal
// require('sherpa-onnx-node') into a hashed specifier that doesn't exist on disk.
function nodeRequire(id: string) {
  return eval('require')(id)
}

async function getSherpa(): Promise<SherpaOnnxModule> {
  if (!sherpaModule) sherpaModule = nodeRequire('sherpa-onnx-node') as SherpaOnnxModule
  return sherpaModule
}

function modelPaths() {
  const dir = getSherpaSttDir()
  return {
    dir,
    encoder: path.join(dir, 'encoder.onnx'),
    decoder: path.join(dir, 'decoder.onnx'),
    joiner: path.join(dir, 'joiner.onnx'),
    tokens: path.join(dir, 'tokens.txt'),
  }
}

export function isSherpaSttInstalled(): boolean {
  const { encoder, decoder, joiner, tokens } = modelPaths()
  return fs.existsSync(encoder) && fs.existsSync(decoder) && fs.existsSync(joiner) && fs.existsSync(tokens)
}

export async function downloadSherpaSttModel(onProgress?: (percent: number) => void): Promise<void> {
  const { dir } = modelPaths()
  fs.mkdirSync(dir, { recursive: true })

  const tmpArchive = path.join(os.tmpdir(), `sherpa-stt-${randomUUID()}.tar.bz2`)
  await downloadFileWithProgress(MODEL_URL, tmpArchive, percent => {
    if (percent >= 0) onProgress?.(Math.round(percent * 0.95))
  })

  try {
    // tar's own `strip: 1` option (meant to drop the archive's single top-level folder, same
    // trick sherpa-tts.ts uses for Piper voices) doesn't actually strip anything for this
    // archive — verified live, reproducible with both the root and the packaged app's copy of
    // the exact same 'tar' version: the top-level folder is still there, one level too deep,
    // nested inside itself. Extracting as-is and moving the contents up by hand sidesteps
    // whatever's actually wrong with strip instead of chasing it further.
    await pipeline(fs.createReadStream(tmpArchive), bz2(), tar.extract({ cwd: dir }))
    const nested = path.join(dir, MODEL_ID)
    if (fs.existsSync(nested)) {
      for (const f of fs.readdirSync(nested)) {
        fs.renameSync(path.join(nested, f), path.join(dir, f))
      }
      fs.rmSync(nested, { recursive: true, force: true })
    }
  } finally {
    fs.unlink(tmpArchive, () => {})
  }

  onProgress?.(100)
  if (!isSherpaSttInstalled()) throw new Error('El modelo se descargó pero no se encontraron los archivos esperados')
}

export function deleteSherpaSttModel(): void {
  fs.rmSync(modelPaths().dir, { recursive: true, force: true })
  recognizerCache = null
}

type Recognizer = InstanceType<SherpaOnnxModule['OfflineRecognizer']>
let recognizerCache: Recognizer | null = null

async function getRecognizer(): Promise<Recognizer> {
  if (recognizerCache) return recognizerCache
  if (!isSherpaSttInstalled()) throw new Error('El modelo de transcripción local no está descargado')
  const sherpa = await getSherpa()
  const { encoder, decoder, joiner, tokens } = modelPaths()
  recognizerCache = new sherpa.OfflineRecognizer({
    modelConfig: {
      transducer: { encoder, decoder, joiner },
      tokens,
      numThreads: 1,
      provider: 'cpu',
    },
    decodingMethod: 'greedy_search',
  })
  return recognizerCache
}

async function toWav16kMono(audioPath: string): Promise<string> {
  const wavPath = path.join(os.tmpdir(), `sherpa-stt-${randomUUID()}.wav`)
  await execFileAsync(ffmpegBinPath, ['-i', audioPath, '-ar', '16000', '-ac', '1', '-y', wavPath])
  return wavPath
}

/** Transcribes audio fully offline (no API key, no network) using the local NeMo model. */
export async function transcribeSherpaLocal(audioPath: string): Promise<TranscriptSegment[]> {
  const sherpa = await getSherpa()
  const recognizer = await getRecognizer()
  const wavPath = await toWav16kMono(audioPath)

  try {
    const wave = sherpa.readWave(wavPath)
    const stream = recognizer.createStream()
    stream.acceptWaveform({ samples: wave.samples, sampleRate: wave.sampleRate })
    recognizer.decode(stream)
    const result = recognizer.getResult(stream)

    // No word-level "end" timestamp is given directly — approximate each token's end as the
    // next token's start (or +0.3s for the last one), same shape mergeWhisperChunksToSegments
    // already expects from the browser/Gemini Whisper paths.
    const chunks = result.tokens.map((text, i) => ({
      text,
      timestamp: [result.timestamps[i], result.timestamps[i + 1] ?? result.timestamps[i] + 0.3] as [number, number],
    }))
    return mergeWhisperChunksToSegments(chunks)
  } finally {
    fs.unlink(wavPath, () => {})
  }
}
