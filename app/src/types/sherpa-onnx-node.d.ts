// sherpa-onnx-node ships no TypeScript types. This declares just the surface lib/sherpa-tts.ts
// actually uses (OfflineTts, GenerationConfig, writeWave) — see the real shape confirmed against
// node_modules/sherpa-onnx-node/types.js (JSDoc-only) and the project's own Node.js examples
// (nodejs-addon-examples/test_tts_non_streaming_vits_piper_en.js).
declare module 'sherpa-onnx-node' {
  export interface OfflineTtsVitsModelConfig {
    model: string
    tokens: string
    dataDir?: string
    lexicon?: string
    noiseScale?: number
    noiseScaleW?: number
    lengthScale?: number
  }

  export interface OfflineTtsModelConfig {
    vits?: OfflineTtsVitsModelConfig
    numThreads?: number
    provider?: string
    debug?: boolean
  }

  export interface OfflineTtsConfig {
    model: OfflineTtsModelConfig
    maxNumSentences?: number
    silenceScale?: number
  }

  export interface GeneratedAudio {
    samples: Float32Array
    sampleRate: number
  }

  export class GenerationConfig {
    constructor(opts?: { sid?: number; speed?: number; silenceScale?: number })
  }

  export class OfflineTts {
    constructor(config: OfflineTtsConfig)
    numSpeakers: number
    sampleRate: number
    generate(req: { text: string; generationConfig?: GenerationConfig }): GeneratedAudio
  }

  export function writeWave(filename: string, wave: { samples: Float32Array; sampleRate: number }): void
}
