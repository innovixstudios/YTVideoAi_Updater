import path from 'path'
import fs from 'fs'
import { getProjectDir } from './storage'

export type CostEntry = {
  id: string
  timestamp: string
  type: 'text' | 'image' | 'audio' | 'video-prompts'
  description: string
  model: string
  inputTokens?: number
  outputTokens?: number
  characters?: number
  images?: number
  costUSD: number
}

// Text model pricing (USD per 1M tokens) — non-thinking mode
const GEMINI_PRICES: Record<string, { input: number; output: number }> = {
  'gemini-2.5-flash':   { input: 0.075,  output: 0.30  },
  'gemini-2.5-pro':     { input: 1.25,   output: 10.00 },
  'gemini-2.0-flash-lite': { input: 0.0375, output: 0.15 },
  // deepseek-chat/-reasoner were retired 2026-07-24 (see textgen.ts) — kept here only so old
  // cost-log entries that recorded those names still price correctly when displayed.
  'deepseek-chat':      { input: 0.14,   output: 0.28  },
  'deepseek-reasoner':  { input: 0.14,   output: 0.28  },
  'deepseek-v4-flash':  { input: 0.14,   output: 0.28  },
  // v4-pro pricing not yet confirmed against a real invoice — carried over as an estimate
  // (2x v4-flash) until verified, same as the other prices in this table originally were.
  'deepseek-v4-pro':    { input: 0.28,   output: 0.42  },
  'default':            { input: 0.075,  output: 0.30  },
}

// Gemini image generation — per image (estimate)
const GEMINI_IMAGE_PRICE_USD = 0.039

// ElevenLabs TTS — per 1000 characters. Was hardcoded to $0.30/1k (an old Creator-plan guess).
// Verified against a real bill: a project that logged $2.2998 at the old $0.30/1k rate for 7666
// characters was confirmed by the user to have actually cost $0.39 on ElevenLabs — that's
// $0.05/1000 chars, ~6x lower than what we were charging. Using that real-world-verified rate.
const ELEVENLABS_TTS_PRICE_PER_1K_CHARS = 0.05

// ElevenLabs Speech-to-Text (Scribe) — billed per audio minute, not characters. $0.22/hour.
const ELEVENLABS_STT_PRICE_PER_MINUTE = 0.22 / 60

export function calcTextCost(model: string, inputTokens: number, outputTokens: number): number {
  const key = Object.keys(GEMINI_PRICES).find(k => model.includes(k)) || 'default'
  const prices = GEMINI_PRICES[key]
  return (inputTokens / 1_000_000) * prices.input + (outputTokens / 1_000_000) * prices.output
}

export function calcImageCost(count = 1): number {
  return count * GEMINI_IMAGE_PRICE_USD
}

export function calcAudioCost(characters: number): number {
  return (characters / 1000) * ELEVENLABS_TTS_PRICE_PER_1K_CHARS
}

export function calcSTTCost(audioDurationSeconds: number): number {
  return (audioDurationSeconds / 60) * ELEVENLABS_STT_PRICE_PER_MINUTE
}

function getCostsFile(userId: string, proyectoId: string): string {
  return path.join(getProjectDir(userId, proyectoId), 'costos.json')
}

export function readCosts(userId: string, proyectoId: string): CostEntry[] {
  const file = getCostsFile(userId, proyectoId)
  if (!fs.existsSync(file)) return []
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'))
  } catch {
    return []
  }
}

export function logCost(userId: string, proyectoId: string, entry: Omit<CostEntry, 'id' | 'timestamp'>): void {
  const costs = readCosts(userId, proyectoId)
  costs.push({
    ...entry,
    id: Math.random().toString(36).slice(2),
    timestamp: new Date().toISOString(),
  })
  fs.writeFileSync(getCostsFile(userId, proyectoId), JSON.stringify(costs, null, 2))
}

export function getTotalCost(userId: string, proyectoId: string): number {
  return readCosts(userId, proyectoId).reduce((sum, e) => sum + e.costUSD, 0)
}
