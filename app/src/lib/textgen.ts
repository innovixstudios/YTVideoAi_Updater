import { GoogleGenAI, HarmCategory, HarmBlockThreshold } from '@google/genai'
import type { Config } from '@/types'

// ── Unified text-generation provider (Gemini | DeepSeek) ─────────────────────
// All text tasks (script, metadata, scene breakdown, image/video prompts) route
// through textComplete(). Image generation and audio STT/TTS stay on their own
// providers — DeepSeek is text-only.

export interface TextGenCfg {
  provider: 'gemini' | 'deepseek'
  apiKey: string
  model: string
}

export type TokenUsage = { inputTokens: number; outputTokens: number }

const SAFETY_OFF = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT,        threshold: HarmBlockThreshold.OFF },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,       threshold: HarmBlockThreshold.OFF },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.OFF },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.OFF },
]

// 'deepseek-chat' was a legacy alias for this — DeepSeek retired it (and 'deepseek-reasoner')
// on 2026-07-24, now rejecting both with a 400 unless the real model id is used.
export const DEEPSEEK_DEFAULT_MODEL = 'deepseek-v4-flash'
const DEEPSEEK_MAX_OUTPUT = 8192 // deepseek-v4-flash hard cap

/** Resolve the active text provider from user config. */
export function getTextGen(config: Config): TextGenCfg {
  if (config.textProvider === 'deepseek' && config.deepseekApiKey) {
    return { provider: 'deepseek', apiKey: config.deepseekApiKey, model: DEEPSEEK_DEFAULT_MODEL }
  }
  return { provider: 'gemini', apiKey: config.geminiApiKey, model: config.geminiTextModel || 'gemini-2.5-flash' }
}

export interface TextCompleteOpts {
  prompt: string
  system?: string
  maxTokens?: number
  /** Gemini-only structured output schema. DeepSeek callers must embed JSON format instructions in the prompt. */
  geminiJsonSchema?: unknown
}

export interface TextCompleteResult {
  text: string
  usage: TokenUsage
  blockReason?: string
  finishReason?: string
}

export async function textComplete(cfg: TextGenCfg, opts: TextCompleteOpts): Promise<TextCompleteResult> {
  if (cfg.provider === 'deepseek') {
    const res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          ...(opts.system ? [{ role: 'system', content: opts.system }] : []),
          { role: 'user', content: opts.prompt },
        ],
        max_tokens: Math.min(opts.maxTokens ?? DEEPSEEK_MAX_OUTPUT, DEEPSEEK_MAX_OUTPUT),
      }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`DeepSeek API error ${res.status}: ${body.slice(0, 300)}`)
    }
    const data = await res.json()
    return {
      text: data.choices?.[0]?.message?.content ?? '',
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
      },
      finishReason: data.choices?.[0]?.finish_reason,
    }
  }

  // Gemini
  const ai = new GoogleGenAI({ apiKey: cfg.apiKey })
  const config: Record<string, unknown> = { safetySettings: SAFETY_OFF }
  if (opts.system) config.systemInstruction = opts.system
  if (opts.maxTokens) config.maxOutputTokens = opts.maxTokens
  if (opts.geminiJsonSchema) {
    config.responseMimeType = 'application/json'
    config.responseSchema = opts.geminiJsonSchema
  }
  const response = await ai.models.generateContent({ model: cfg.model, contents: opts.prompt, config })
  const text = response.text
    ?? response.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('')
    ?? ''
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const anyResp = response as any
  return {
    text,
    usage: {
      inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
    },
    blockReason: anyResp.promptFeedback?.blockReason,
    finishReason: response.candidates?.[0]?.finishReason,
  }
}

/** Standard empty-response error, provider-aware. */
export function emptyTextError(cfg: TextGenCfg, r: TextCompleteResult, context = ''): Error {
  const name = cfg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'
  if (r.blockReason === 'PROHIBITED_CONTENT') {
    return new Error(`${name} bloqueó esta idea por contenido prohibido. Intenta redactar la idea de forma diferente.`)
  }
  return new Error(
    `${name} no devolvió texto${context ? ` (${context})` : ''}` +
    (r.blockReason ? ` blockReason:${r.blockReason}` : '') +
    (r.finishReason ? ` finishReason:${r.finishReason}` : '')
  )
}
