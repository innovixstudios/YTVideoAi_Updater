import { GoogleGenAI, HarmCategory, HarmBlockThreshold } from '@google/genai'
import { Language, Paso1Data, ImagenVisual, Personaje, Locacion, AspectRatio, MiniaturaConcept, TranscriptSegment, VideoPromptShot } from '@/types'
import { textComplete, emptyTextError, type TextGenCfg } from './textgen'
import { compositeSideBySide } from './ffmpeg-utils'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { randomUUID } from 'crypto'

export type { TextGenCfg } from './textgen'
export { getTextGen } from './textgen'

const SAFETY_OFF = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT,       threshold: HarmBlockThreshold.OFF },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,      threshold: HarmBlockThreshold.OFF },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.OFF },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.OFF },
]

const langName: Record<Language, string> = { es: 'Spanish', en: 'English', pt: 'Portuguese' }

export type TokenUsage = { inputTokens: number; outputTokens: number }
function usage(resp: { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } | null }): TokenUsage {
  return {
    inputTokens: resp.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: resp.usageMetadata?.candidatesTokenCount ?? 0,
  }
}
function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return { inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens }
}

// ── Shared scene-continuity rules for image-prompt generation ──────────────────────────────
// Without an explicit anchor, each shot's prompt is generated in isolation and the model
// happily invents a brand-new unrelated location/concept for every line — especially for
// reflective/introspective narration that has no concrete external subject, which it tends to
// illustrate as a disconnected metaphor (a labeled jar, a comic-strip panel, a map) instead of
// continuing the scene that's actually playing out. These two blocks fix that.

const CONTINUITY_DEFAULT_RULE = `CONTINUITY IS THE DEFAULT: unless THIS shot's own narration explicitly signals a change of place or time ("later", "meanwhile", "the next morning", a newly named location), assume it continues in the EXACT SAME physical setting, time of day, and visible character(s) as the immediately preceding shot. Reflective, introspective, or emotional narration that continues the same ongoing moment is NOT a cue to invent a new unrelated scene, comic-panel, labeled object, or abstract metaphor — keep illustrating the SAME ongoing scene, just adjust camera/pose. Only switch to a distinct illustrative treatment (per the variety rule) when the narration itself states a concrete external fact unrelated to the ongoing scene.`

const NO_INVENTED_TEXT_RULE = `DO NOT INVENT ON-SCREEN TEXT: never manufacture a new sign, label, jar, poster, or speech-bubble caption that literalizes the narration's own words or phrases (e.g. do not render a jar labeled with the sentence being narrated, or a caption echoing it verbatim). Only include on-screen text for objects that would plausibly and pre-existingly have real text in that setting (an actual street sign, an existing product label, a book's real title) — never as a way to spell out the narration itself.`

// Video-generation platforms (Google Flow/Veo, Kling, Runway, etc.) auto-reject prompts that
// read as depicting their prohibited categories — the model burns the user's generation
// credits on a rejection instead of a video. Since this app's narration content (betrayal/
// revenge stories, dramatic confrontations) sits right next to those categories, every prompt
// that ends up describing a scene needs this rule, not just the ones with obvious risk.
const CONTENT_SAFETY_RULE = `CONTENT SAFETY (video-generation platforms auto-reject prompts that violate this, wasting the user's generation credits — treat this as a hard constraint, not a suggestion): never describe graphic violence, gore, blood, torture, or the physical act of hitting/stabbing/shooting/strangling someone — if the narration implies violence, danger, or a physical confrontation, depict it through TENSION instead: braced posture, clenched fists, a raised hand stopped mid-air, fearful/angry expressions, dramatic framing and lighting, the moment just before impact or the aftermath — never the graphic act itself, never visible blood or injury. Never describe sexual content, nudity, or anything meant for sexual gratification. Never depict self-harm, suicide, or drug use/manufacturing. Never name or visually describe a real, identifiable public figure/celebrity/politician as the subject — only original, generic-looking characters. Keep any conflict, threat, weapon, or confrontation at a PG-13 cinematic level: implied danger and emotional intensity, not graphic harm.`

function continuityAnchor(prevPrompt?: string): string {
  return prevPrompt
    ? `\nPREVIOUS SHOT'S PROMPT (continue from this exact setting/characters unless told otherwise): "${prevPrompt}"`
    : ''
}

// Modo 'drama' only — real screenplay format instead of narration prose: every beat (action or
// dialogue) is its own tagged line so the deterministic parser (splitGuionDrama) can split it
// into one 8s fragment per beat without another AI call. No soliloquies/internal monologue —
// only what's said out loud or physically happens, since Veo 3.1 bakes the voice performance
// straight into the generated video (no separate TTS step exists for this mode at all).
function guionFieldDrama(l: string, duracion: number): string {
  return `"guion": "A real screenplay — write the scene headings/action/dialogue TEXT in ${l}, but ALWAYS keep the tags themselves literally as ESCENA / ACCIÓN / DIÁLOGO (never translate the tags). STRICT FORMAT, one tagged line per beat, blank line between scenes:\\n\\nESCENA 1 — INT. LUGAR - DÍA (or EXT./NOCHE as needed)\\nACCIÓN: one short, concrete, physical beat (a single action/reaction/movement) — never more than one beat per line.\\nDIÁLOGO (@NombrePersonaje): the exact line of dialogue that personaje says out loud.\\nACCIÓN: ...\\nDIÁLOGO (@OtroPersonaje): ...\\n\\nESCENA 2 — EXT. OTRO LUGAR - NOCHE\\n...\\n\\nDIÁLOGO's parenthesis ALWAYS starts with @ followed by the personaje's name (e.g. \\"DIÁLOGO (@Renata): ...\\") — this is how each character is tagged/referenced consistently throughout the whole screenplay, use the exact same @name every time that personaje speaks.\\n\\nBEAT RATIO — roughly 90% DIÁLOGO, 10% ACCIÓN: this is a dialogue-driven drama, not a silent-film montage — the story must be told mainly THROUGH what characters say to each other, not through action beats describing what's happening. Use ACCIÓN sparingly: only to open a scene (establishing where/who), mark a meaningful physical turn (someone stands up, slams a door, pulls a weapon), or land a reaction beat where a look/gesture matters more than any line could — never as filler between every line of dialogue, and never to narrate something a character could just as easily say. If you catch yourself writing ACCIÓN, ACCIÓN, ACCIÓN in a row with little dialogue, you're doing it wrong for this format — favor a real back-and-forth exchange (several consecutive DIÁLOGO lines from different characters) over describing the scene.\\n\\nRULES: NO markdown formatting anywhere (no **bold**, no *italics*, no _underscores_, no # headings, no backticks) — dialogue lines are read aloud verbatim, only normal punctuation is allowed. NO internal monologue, NO soliloquies, NO narrator voice-over — only lines a character actually SAYS OUT LOUD or things that PHYSICALLY happen on screen. Break every moment into MANY small beats — a character arriving, looking around, reacting, THEN speaking are separate ACCIÓN/DIÁLOGO lines, never compressed into one. Prefer real back-and-forth dialogue exchanges (several DIÁLOGO lines per conversation) over a single line summarizing what was said. Must cover the full ~${duracion} seconds of story at a natural, unhurried pace (~8 seconds of screen time per beat line) — do not rush through the plot to finish early; keep adding scenes/beats/dialogue exchanges until the story is fully and unhurriedly told."`
}

function buildScriptPrompt(idea: string, duracion: number, lang: Language, skipGuion = false, libraryReuseBlock = '', fichaEstricta = false, formato: 'narracion' | 'guion' = 'narracion', targetWordsOverride?: number, registro: 'confesional' | 'neutral' = 'confesional'): string {
  const l = langName[lang]
  // Masivo passes an explicit override sized to match how many words actually fit per 8s
  // fragment downstream (splitGuionIntoFragmentosVeoS caps at 13 words/fragment, ~97wpm
  // effective throughput) — the default 140wpm assumption here produces a guion that's the
  // right LENGTH for the requested duration read aloud, but re-chunks into far MORE (shorter)
  // 8s fragments than the target implies, since 140wpm content doesn't fit 13 words per 8s.
  const targetWords = targetWordsOverride ?? Math.round((duracion / 60) * 140)
  const minWords = Math.round(targetWords * 0.9)
  const maxWords = Math.round(targetWords * 1.1)
  const registroNota = registro === 'neutral'
    ? 'Narrative script ready for AI voice-over — use whichever narrative voice actually fits this idea (first-person, third-person, or an objective narrator explaining/telling it) — do NOT default to first-person confessional tone unless the idea itself is clearly a personal confession. Match the tone to the idea itself (can be informational, dramatic, playful, suspenseful, etc.) instead of imposing a fixed register.'
    : 'Pure first-person narrative script ready for AI voice-over. Emotional, dramatic, confessional tone.'
  const guionField = skipGuion ? '' : formato === 'guion'
    ? `\n  ${guionFieldDrama(l, duracion)},`
    : `
  "guion": "${registroNota} NO scene descriptions, NO camera directions, NO technical markup, NO [SCENE:], NO VO:, NO [TEXT:], NO stage directions. NO markdown formatting whatsoever — NO **bold**, NO *italics*, NO _underscores_, NO # headings, NO backticks: this text is read aloud verbatim by a narrator/TTS, so it must contain ONLY the words to be spoken and normal punctuation (periods, commas, question/exclamation marks, quotes). Write ONLY the spoken narration exactly as it will be read aloud. Natural pauses using short sentences and paragraph breaks. MUST be between ${minWords} and ${maxWords} words (~${duracion} seconds at normal narration pace) — do NOT end the story early just because it feels complete; keep developing scenes, internal dialogue, and detail until you reach at least ${minWords} words.",`

  // Modo 'continuidad' only — this project's video runs 10-20+ minutes across dozens of
  // consecutive fragments, far more than Clásico/VEO S/Variable ever hold a single character or
  // location on screen for. The base "MINIMUM 100 words" prompt already covers most visual
  // traits, but leaves room for the model to reword/approximate on later reuse — for a long
  // video that drift becomes visible (same character subtly changing outfit/hair color across
  // fragments). This appends a stricter "lock every value down exactly" instruction instead of
  // replacing the base one, so nothing here can affect Clásico/VEO S/Variable at all.
  const fichaEstrictaNote = fichaEstricta
    ? ' FICHA DE COHERENCIA ESTRICTA: this prompt is the single source of truth for this character/location across a 10-20+ minute video with dozens of shots — every value (hair color, exact garment colors/style, palette, architectural details) must be a SPECIFIC, UNAMBIGUOUS choice (e.g. "dark brown hair" not "brown-ish hair", "a navy blue wool coat" not "a coat"), never a range or approximation, since it will be reused verbatim in every single shot without rewording.'
    : ''

  return `You are a professional video script writer and creative director. Generate ALL content in ${l}.

Create a complete video production package for this idea:
"${idea}"

Target video duration: ${duracion} seconds

PROTAGONIST/NARRATOR GENDER RULE: when creating the main protagonist/narrator character, default to a MALE character UNLESS the script/idea contains a clear, explicit signal that the protagonist is a woman (e.g. "eres una mujer", feminine self-references, other characters addressing them with feminine grammar, or the idea explicitly describes a female protagonist). Only create a female protagonist when such a clear signal exists — otherwise default to male. This male-default ONLY applies when the protagonist's gender is genuinely ambiguous — it is NOT a rule to apply to every character.

SECONDARY CHARACTER GENDER RULE: every OTHER personaje's physical description (age, build, face, etc.) MUST match the gender the character's own NAME implies in ${l} (e.g. a personaje named "Ana", "María", "Elena" is a woman; "Juan", "Carlos", "Diego" is a man) — never default to male description text for a character who was given a clearly female name, and vice versa. If a name is genuinely gender-ambiguous or invented, use context (pronouns/grammar used about them elsewhere in the story) to decide; only fall back to the protagonist rule above if this specific personaje IS the protagonist/narrator with no signal either way.

Return ONLY a valid JSON object with this exact structure (no markdown, no code blocks):
{
  "guia": "Production guide covering: story tone, narrative style, target audience, emotional arc, pacing notes. No camera or technical directions.",
  "contexto": "1-2 short sentences naming ONLY the factual setting/subject anchor of this whole video — era, place, culture, or topic (e.g. 'Guerra en el Japón feudal, samuráis, siglo XVI' or 'Océano Atlántico, fauna marina de aguas abiertas'). This gets injected into EVERY shot's prompt so generic/unnamed recurring elements (soldiers, fish, a crowd, background people — anything that ISN'T a named personaje/locación below) stay anchored to the same setting instead of drifting shot to shot. Do NOT include visual-style words here (realistic, cinematic, cartoon, lighting mood, camera type, etc.) — that comes from a separate style setting, keep this purely about WHAT/WHERE/WHEN, not HOW it looks rendered.",
  "personajes": [
    {
      "nombre": "Character name",
      "descripcion": "Brief description of the character's role and personality",
      "prompt": "Written in ENGLISH regardless of ${l} (same as every other image-generation prompt in this app). MINIMUM 100 words. Extremely detailed image generation prompt for this character, covering: exact age, build/body type, face shape, eye color and expression, hair (color/length/style), skin tone, full clothing/outfit description (garments, colors, textures, accessories), posture and characteristic gesture, and overall style (photorealistic/illustrated, lighting mood). This exact prompt gets pasted verbatim into every shot where the character appears, so it must fully lock down their appearance — leave nothing to the model's imagination.${fichaEstrictaNote}"
    }
  ],
  "locaciones": [
    {
      "nombre": "Location name",
      "descripcion": "Brief description",
      "prompt": "Written in ENGLISH regardless of ${l} (same as every other image-generation prompt in this app). MINIMUM 100 words. Extremely detailed image generation prompt for this location, covering: type of place and layout, time of day, weather/season if outdoors, architectural/decor details, materials and textures, color palette, lighting quality and source, atmosphere/mood, and any distinctive background elements. This exact prompt gets pasted verbatim into every shot set in this location, so it must fully lock down the environment — leave nothing to the model's imagination.${fichaEstrictaNote}"
    }
  ],
  "props": [
    {
      "nombre": "Prop name",
      "descripcion": "Brief description",
      "prompt": "Written in ENGLISH regardless of ${l}. Detailed image generation prompt for this prop: material, color, size, style, lighting"
    }
  ],
  "titulosSEO": [
    "SEO optimized title 1",
    "SEO optimized title 2",
    "SEO optimized title 3",
    "SEO optimized title 4",
    "SEO optimized title 5"
  ],
  "titulosMiniatura": [
    "Thumbnail title 1 (short, punchy, max 6 words)",
    "Thumbnail title 2",
    "Thumbnail title 3"
  ],
  "descripcion": "Full YouTube/social media description with hook, main content summary, call to action, relevant keywords naturally integrated",
  "etiquetas": "tag1, tag2, tag3, tag4, tag5, tag6, tag7, tag8, tag9, tag10, tag11, tag12, tag13, tag14, tag15"${guionField}
}

Be creative, professional and detailed. Generate realistic number of characters, locations and props based on the idea complexity.${libraryReuseBlock}`
}

function repairTruncatedJSON(s: string): string {
  // Single string-aware pass: tally unclosed braces/brackets and find the last
  // STRUCTURAL comma/close (i.e. outside any string literal — prompt text is full
  // of commas, so a naive whole-string search picks a comma inside the cut-off
  // string and mangles it).
  let inString = false
  let escaped = false
  let braces = 0
  let brackets = 0
  let lastStructuralComma = -1
  let lastStructuralClose = -1

  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (escaped) { escaped = false; continue }
    if (c === '\\') { escaped = true; continue }
    if (c === '"') { inString = !inString; continue }
    if (inString) continue
    if (c === '{') braces++
    else if (c === '}') { braces--; lastStructuralClose = i }
    else if (c === '[') brackets++
    else if (c === ']') { brackets--; lastStructuralClose = i }
    else if (c === ',') lastStructuralComma = i
  }

  let result: string
  if (lastStructuralComma > lastStructuralClose && braces > 0) {
    // Drop the incomplete trailing item entirely — safe, this comma is outside any string
    result = s.slice(0, lastStructuralComma)
  } else {
    result = inString ? s + '"' : s
  }

  for (let i = 0; i < braces; i++) result += '}'
  for (let i = 0; i < brackets; i++) result += ']'
  return result
}

/** Models sometimes emit raw newlines/tabs inside a JSON string value (e.g. a multi-paragraph
 * guion) instead of escaping them as \n — JSON.parse rejects that outright. Escape control
 * characters found while inside a string literal, leaving structural whitespace untouched. */
function escapeControlCharsInStrings(s: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inString && !escaped) {
      if (c === '\n') { out += '\\n'; continue }
      if (c === '\r') { out += '\\r'; continue }
      if (c === '\t') { out += '\\t'; continue }
    }
    if (escaped) { escaped = false; out += c; continue }
    if (c === '\\') { escaped = true; out += c; continue }
    if (c === '"') { inString = !inString; out += c; continue }
    out += c
  }
  return out
}

// Long screenplay-style guiones (Drama, Continuidad) often embed quoted dialogue inside a
// string value — e.g. `DIÁLOGO (@Juan): dice "hola" a María` — and the model frequently forgets
// to escape those inner quotes as \" in the JSON it returns, which prematurely closes the string
// and corrupts everything after it ("Expected ',' or '}' after property value"). Repairs this by
// deciding, for every unescaped quote found while already inside a string, whether it's really
// the string's closing quote (the next meaningful character is a JSON structural one: , } ] : or
// end-of-input) or just literal content the model forgot to escape — in which case it gets
// escaped here instead of ending the string early.
function escapeStrayQuotesInStrings(s: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (escaped) { escaped = false; out += c; continue }
    if (c === '\\') { escaped = true; out += c; continue }
    if (c === '"') {
      if (!inString) { inString = true; out += c; continue }
      let j = i + 1
      while (j < s.length && /\s/.test(s[j])) j++
      const next = s[j]
      const isRealEnd = next === undefined || next === ',' || next === '}' || next === ']' || next === ':'
      if (isRealEnd) { inString = false; out += c; continue }
      out += '\\"'
      continue
    }
    out += c
  }
  return out
}

export function extractJSON(raw: string): string {
  if (!raw || !raw.trim()) throw new Error('Gemini returned empty response')
  let s = escapeStrayQuotesInStrings(escapeControlCharsInStrings(raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()))
  const objStart = s.indexOf('{')
  const arrStart = s.indexOf('[')
  if (objStart === -1 && arrStart === -1) throw new Error(`No JSON found in response: ${s.slice(0, 200)}`)
  const isArr = arrStart !== -1 && (objStart === -1 || arrStart < objStart)
  const open = isArr ? '[' : '{'
  const close = isArr ? ']' : '}'
  const start = isArr ? arrStart : objStart
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < s.length; i++) {
    const c = s[i]
    if (escaped) { escaped = false; continue }
    if (c === '\\') { escaped = true; continue }
    if (c === '"') { inString = !inString; continue }
    if (inString) continue
    if (c === open) depth++
    else if (c === close) { depth--; if (depth === 0) return s.slice(start, i + 1) }
  }
  // JSON was truncated — try to repair
  return repairTruncatedJSON(s.slice(start))
}

function applyPromptVariables(prompt: string, idea: string, duracion: number, lang: Language): string {
  const l = langName[lang]
  return prompt
    // Any bracketed "[INSERTA ... AQUÍ ...]" placeholder → the project idea
    .replace(/\[INSERTA[^\]]*\]/gi, idea)
    // Generic theme placeholders
    .replace(/\[(TEMA|IDEA|HISTORIA|TÓPICO|TOPICO|ASUNTO)[^\]]*\]/gi, idea)
    .replace(/\[DURACION\]/gi, String(duracion))
    .replace(/\[IDIOMA\]/gi, l)
}

// Detects a "guia"-style production-summary response (labeled fields like "Tono:", "Ritmo:")
// that a model sometimes returns instead of actual narration — see generateScript.
function looksLikeProductionGuide(text: string): boolean {
  // No line-start anchor: models often run these labels together in one paragraph
  // ("Tono: reflexivo... Público objetivo: ... Arco emocional: ...") rather than one per line.
  const markers = text.match(/\b(tono|ritmo|p[uú]blico objetivo|arco emocional|arco narrativo|target audience|tone|pacing)\s*:/gim)
  return (markers?.length ?? 0) >= 2
}

export async function generateScript(
  tg: TextGenCfg,
  idea: string,
  duracion: number,
  lang: Language,
  customPromptGuion?: string | null,
  libraryReuseBlock = '',
  // Only set by modo 'continuidad' (long-form, 10-20+ min) — every other mode omits this and
  // gets the exact same behavior as before. Swaps the target-range word count (aim for X±10%)
  // for a floor-only one (never less than X, no forced ceiling) plus an instruction to expand
  // scenes/dialogue instead of summarizing to hit a shorter length.
  // formato 'guion' — only set by modo 'drama' — swaps the narration-prose guion field for a
  // real screenplay (ESCENA/ACCIÓN/DIÁLOGO tagged lines), used by the deterministic
  // splitGuionDrama parser downstream. Every other mode omits this and is unaffected.
  // targetWords — only set by Modo Masivo — overrides the default 140wpm word-count target (see
  // buildScriptPrompt) with one sized to match how many words actually fit per 8s fragment.
  // registro 'neutral' — only set by Modo Masivo — drops the hardcoded first-person/confessional
  // tone (tuned for this app's original traición/venganza niche) in favor of whatever narrative
  // voice actually fits the idea, since Masivo's ideas are open-ended/factual as often as not.
  opts?: { noSummarize?: boolean; formato?: 'narracion' | 'guion'; targetWords?: number; registro?: 'confesional' | 'neutral' }
): Promise<{ paso1: Paso1Data; usage: TokenUsage }> {
  let totalUsage: TokenUsage = { inputTokens: 0, outputTokens: 0 }
  const noSummarize = !!opts?.noSummarize
  const formato = opts?.formato ?? 'narracion'

  let guion: string
  if (customPromptGuion) {
    const targetWords = opts?.targetWords ?? Math.round((duracion / 60) * (noSummarize ? 120 : 140))
    const minWords = noSummarize ? targetWords : Math.round(targetWords * 0.9)
    // Not a real ceiling when noSummarize — just a generous headroom multiplier for token
    // budgeting below, the prompt itself explicitly says there's no cap.
    const maxWords = noSummarize ? targetWords * 2.5 : Math.round(targetWords * 1.1)
    const minutes = Math.max(1, Math.round(duracion / 60))

    // The style prompt is sent VERBATIM (minus bracket placeholders, since the idea
    // is passed as its own layer). Length/duration in the prompt is ignored — the
    // platform (panel duration) is the single source of truth for length.
    const stylePrompt = applyPromptVariables(customPromptGuion, idea, duracion, lang)
      .replace(/\[[^\]]*\]/g, '') // drop leftover bracket placeholders
      .trim()

    const longitudRule = noSummarize
      ? `LONGITUD — la define la plataforma, NO el prompt: el guion debe tener COMO MÍNIMO ${minWords} palabras (~${minutes} minuto(s) de locución) — no hay techo, si la historia da para más segui desarrollándola. IGNORA por completo cualquier número de palabras, cantidad de minutos o duración mencionada dentro del prompt de estilo o de la idea.
RITMO: este es un guion de larga duración — NUNCA resumas ni aceleres para llegar rápido al final. Dentro de una misma escena, expandí diálogos, pensamientos internos, microacciones y detalles del entorno a lo largo de varios párrafos antes de saltar a un nuevo espacio o tiempo. Preferí quedarte de más en una escena (tensión, subtexto, reacciones) antes que resumir el conflicto en una sola frase.`
      : `LONGITUD — la define la plataforma, NO el prompt: el guion debe tener entre ${minWords} y ${maxWords} palabras (alrededor de ${minutes} minuto(s) de locución). IGNORA por completo cualquier número de palabras, cantidad de minutos o duración mencionada dentro del prompt de estilo o de la idea.`

    // Layered prompt: 1) platform rules (system) · 2) style prompt · 3) the video idea
    const systemInstruction = `Eres un guionista profesional. Sigue al pie de la letra el PROMPT DE ESTILO del usuario (tono, personaje, estructura, contenido). Tiene prioridad absoluta, salvo por las reglas de esta instrucción.

${longitudRule}
FORMATO: responde SOLO con el texto narrado, sin títulos, sin numeración, sin comentarios ni explicaciones. La primera palabra de tu respuesta es la primera palabra del guion. NUNCA uses formato markdown (nada de **negrita**, *cursiva*, _guiones bajos_, # encabezados, comillas invertidas): este texto se lee en voz alta tal cual, solo palabras y puntuación normal (puntos, comas, signos de interrogación/exclamación).
NUNCA respondas con una guía de producción o resumen de intención (líneas del tipo "Tono: ...", "Ritmo: ...", "Público objetivo: ...", "Arco emocional: ...") — eso es un documento aparte que NO se te está pidiendo acá. Tu única salida es la narración en sí, lista para ser leída en voz alta de principio a fin, aunque el PROMPT DE ESTILO esté redactado de forma descriptiva/técnica: siempre transformalo en texto narrado real, nunca lo repitas ni lo resumas tal cual.
CONTENIDO: no agregues introducciones, despedidas, llamados a la acción, peticiones de suscripción ni menciones a un canal o plataforma, salvo que el prompt de estilo lo pida explícitamente.
IDIOMA: escribe en ${langName[lang]}.`

    const recordatorioLongitud = noSummarize
      ? `RECORDATORIO FINAL DE LONGITUD: el guion completo debe tener COMO MÍNIMO ${minWords} palabras, sin techo — no cierres la historia antes de alcanzar ese mínimo, y si ya lo alcanzaste pero la escena no terminó de desarrollarse, seguí. Desarrollá más escenas, diálogos internos, subtexto o detalles del entorno en vez de resumir para terminar antes.`
      : `RECORDATORIO FINAL DE LONGITUD: el guion completo debe tener entre ${minWords} y ${maxWords} palabras. No cierres la historia antes de alcanzar ese mínimo — desarrolla más escenas, diálogos internos o detalles si hace falta para llegar a esa extensión.`

    const contents = `PROMPT DE ESTILO (sígue estas instrucciones de tono y estructura):\n${stylePrompt}\n\n=== IDEA DEL VIDEO ===\nDesarrolla TODO el guion en torno a esta idea concreta:\n${idea}\n\n${recordatorioLongitud}`

    // Generous headroom: thinking-mode tokens are drawn from the same output cap and can
    // roughly match or exceed the visible text length, so a tight per-word estimate risks
    // truncating a perfectly fine guion. Better to over-provision than under-provision here.
    // noSummarize can genuinely run long, so it budgets off the (generous) maxWords estimate
    // instead of the bare target.
    const guionMaxTokens = Math.min(65536, Math.max(8192, Math.ceil((noSummarize ? maxWords : targetWords) * 10)))

    const guionRes = await textComplete(tg, { system: systemInstruction, prompt: contents, maxTokens: guionMaxTokens })
    totalUsage = addUsage(totalUsage, guionRes.usage)
    const raw = guionRes.text
    if (!raw.trim()) throw emptyTextError(tg, guionRes, 'guion')
    if (guionRes.finishReason === 'MAX_TOKENS' || guionRes.finishReason === 'length') {
      throw new Error(
        `El guion se cortó porque llegó al límite de tokens de ${tg.provider === 'deepseek' ? 'DeepSeek (8192 tokens fijo)' : 'Gemini'} antes de terminar. ` +
        `Probá con una duración más corta${tg.provider === 'deepseek' ? ' o cambiá a Gemini en Configuración → APIs' : ''}.`
      )
    }
    const lines = raw.split('\n')
    let startIdx = 0
    for (let i = 0; i < Math.min(lines.length, 8); i++) {
      const l = lines[i].toLowerCase().trim()
      if (!l) { startIdx = i + 1; continue }
      if (l.match(/^(okay|aquí está|aqui esta|he asumido|prepárate|here is|here's|note:|nota:|ignor|guión|guion|script|##|---)/)) {
        startIdx = i + 1
        continue
      }
      break // first real (non-blank, non-preamble) line — stop, this is where the guion starts
    }
    guion = lines.slice(startIdx).join('\n').trim()

    // Some models, when the estilo/prompt de estilo is written in a descriptive/technical way
    // (tono, ritmo, público objetivo, arco emocional...), ignore the "write only narration"
    // instruction and echo back a production-guide-style summary instead of actual narration.
    // Catch that here instead of silently saving a guía as if it were the guion.
    if (looksLikeProductionGuide(guion)) {
      throw new Error(
        'El modelo devolvió una guía de producción (Tono/Ritmo/Público objetivo/Arco emocional) en vez del guion narrado. ' +
        'Volvé a intentar — pasa a veces con prompts de estilo muy descriptivos/técnicos.'
      )
    }
  } else {
    guion = ''
  }

  const metadataPrompt = buildScriptPrompt(idea, duracion, lang, !!customPromptGuion, libraryReuseBlock, noSummarize, formato, opts?.targetWords, opts?.registro ?? 'confesional')
  // When this call also has to produce the guion itself (no custom style prompt), it needs
  // the same generous headroom as the dedicated guion call above — otherwise it silently
  // truncates mid-script, and since this response is JSON, truncation also risks losing the
  // trailing fields (SEO, tags) that the repair logic has to drop along with the cut-off item.
  const metaTargetWords = customPromptGuion ? 0 : Math.round((duracion / 60) * 140)
  const metaMaxTokens = Math.min(65536, Math.max(8192, Math.ceil((metaTargetWords + 1500) * 10)))
  const metaRes = await textComplete(tg, { prompt: metadataPrompt, maxTokens: metaMaxTokens })
  totalUsage = addUsage(totalUsage, metaRes.usage)
  if (!metaRes.text.trim()) throw emptyTextError(tg, metaRes, 'metadatos')
  if (metaRes.finishReason === 'MAX_TOKENS' || metaRes.finishReason === 'length') {
    throw new Error(
      `La generación se cortó porque llegó al límite de tokens de ${tg.provider === 'deepseek' ? 'DeepSeek (8192 tokens fijo)' : 'Gemini'} antes de terminar. ` +
      `Probá con una duración más corta${tg.provider === 'deepseek' ? ' o cambiá a Gemini en Configuración → APIs' : ''}.`
    )
  }
  const parsed = JSON.parse(extractJSON(metaRes.text))
  let guionFinal: string = customPromptGuion ? guion : parsed.guion

  // A word-count instruction in the prompt is a request, not a guarantee — models routinely
  // overshoot it (more so the smaller/tighter the target), and an over-length guion re-chunks
  // into far more/shorter fragments than a fixed-clip-count mode (VEO S, Modo Masivo) promised.
  // Enforced here in code whenever a caller passes an explicit targetWords, instead of trusting
  // the model to have actually respected the range above.
  if (opts?.targetWords && !noSummarize && guionFinal?.trim()) {
    guionFinal = truncarGuionAPalabras(guionFinal, Math.round(opts.targetWords * 1.15))
  }
  if (guionFinal?.trim()) guionFinal = stripMarkdownSymbols(guionFinal)

  return {
    paso1: {
      guia: parsed.guia,
      contexto: parsed.contexto,
      personajes: (parsed.personajes ?? []).map((p: Personaje) => ({ ...p, prompt: withDiptychInstruction(p.prompt) })),
      locaciones: parsed.locaciones,
      props: parsed.props,
      titulosSEO: parsed.titulosSEO,
      titulosMiniatura: parsed.titulosMiniatura,
      descripcion: parsed.descripcion,
      etiquetas: parsed.etiquetas,
      guion: guionFinal,
      guionAprobado: false,
    },
    usage: totalUsage,
  }
}

// Models keep sneaking markdown emphasis (**negrita**, *cursiva*, _subrayado_) into narrated
// guiones despite instructions not to — TTS/narration reads the literal asterisks or the
// downstream fragmento split shows them on screen. Prompt-only fixes proved unreliable (same
// lesson as the character reference-sheet composition bug), so this is enforced in code:
// strip every markdown/control-formatting symbol from the final guion text regardless of what
// the model produced. Never strips normal punctuation (?¿!¡.,;:'"-) — only symbols that have
// no legitimate place in spoken narration.
function stripMarkdownSymbols(text: string): string {
  return text
    .replace(/\*\*?/g, '')   // **negrita** / *cursiva*
    .replace(/__?/g, ' ')    // __subrayado__ / snake_case leftovers — collapse to a space, not glued words
    .replace(/`/g, '')       // `código`
    .replace(/~~?/g, '')     // ~~tachado~~
    .replace(/^#+\s*/gm, '') // # Encabezados markdown
    .replace(/[ \t]{2,}/g, ' ')
}

/** Cuts at the nearest sentence boundary once the running word count crosses maxWords — see
 *  generateScript's opts.targetWords enforcement above. */
function truncarGuionAPalabras(guion: string, maxWords: number): string {
  const oraciones = guion.match(/[^.!?]+[.!?]+["'”]?\s*/g) ?? [guion]
  let acc = ''
  let words = 0
  for (const o of oraciones) {
    const w = o.trim().split(/\s+/).filter(Boolean).length
    if (words > 0 && words + w > maxWords) break
    acc += o
    words += w
  }
  return acc.trim() || guion.trim()
}

export async function analyzeScript(
  tg: TextGenCfg,
  guion: string,
  lang: Language,
  libraryReuseBlock = ''
): Promise<{ paso1: Paso1Data; usage: TokenUsage }> {
  const l = langName[lang]

  const sysInstruction = `You are a professional video production analyst. Generate ALL content in ${l}. Return ONLY valid JSON, no markdown, no code blocks, no explanations.`

  const prompt = `Analyze this script and return a JSON object with exactly these fields:

PROTAGONIST/NARRATOR GENDER RULE: when describing the main protagonist/narrator character, default to a MALE character UNLESS the script contains a clear, explicit signal that the protagonist is a woman (e.g. "eres una mujer", feminine self-references, other characters addressing them with feminine grammar). Only make the protagonist a woman when such a clear signal exists in the script — otherwise default to male. This ONLY applies when the protagonist's gender is genuinely ambiguous — it is NOT a rule to apply to every character.

SECONDARY CHARACTER GENDER RULE: every OTHER personaje's physical description MUST match the gender their own NAME implies in ${l} (e.g. "Ana"/"María" is a woman, "Juan"/"Carlos" is a man) — never default to male description text for a clearly female-named character, or vice versa.
{
  "guia": "Production guide: story tone, narrative style, target audience, emotional arc, pacing notes.",
  "contexto": "1-2 short sentences naming ONLY the factual setting/subject anchor of this whole video — era, place, culture, or topic. Injected into every shot's prompt so generic/unnamed recurring elements stay anchored to the same setting instead of drifting. Do NOT include visual-style words (realistic, cinematic, lighting mood, etc.) — only WHAT/WHERE/WHEN.",
  "personajes": [{"nombre": "Name", "descripcion": "Role and personality", "prompt": "Written in ENGLISH regardless of ${l} (same as every other image-generation prompt in this app). MINIMUM 100 words. Extremely detailed image generation prompt covering: exact age, build/body type, face shape, eye color and expression, hair (color/length/style), skin tone, full clothing/outfit description (garments, colors, textures, accessories), posture and characteristic gesture, and overall style (photorealistic/illustrated, lighting mood). This exact prompt gets pasted verbatim into every shot where the character appears, so it must fully lock down their appearance."}],
  "locaciones": [{"nombre": "Name", "descripcion": "Brief description", "prompt": "Written in ENGLISH regardless of ${l}. MINIMUM 100 words. Extremely detailed image generation prompt covering: type of place and layout, time of day, weather/season if outdoors, architectural/decor details, materials and textures, color palette, lighting quality and source, atmosphere/mood, and distinctive background elements. This exact prompt gets pasted verbatim into every shot set in this location, so it must fully lock down the environment."}],
  "props": [{"nombre": "Name", "descripcion": "Brief description", "prompt": "Written in ENGLISH regardless of ${l}. Detailed image generation prompt"}],
  "titulosSEO": ["SEO title 1","SEO title 2","SEO title 3","SEO title 4","SEO title 5"],
  "titulosMiniatura": ["Short punchy title 1","Short punchy title 2","Short punchy title 3"],
  "descripcion": "Full YouTube description with hook, summary, CTA and keywords",
  "etiquetas": "tag1, tag2, tag3, tag4, tag5, tag6, tag7, tag8, tag9, tag10, tag11, tag12, tag13, tag14, tag15"
}${libraryReuseBlock}

SCRIPT:
${guion}`

  const res = await textComplete(tg, { system: sysInstruction, prompt, maxTokens: 16384 })
  if (!res.text.trim()) throw emptyTextError(tg, res, 'analyze')
  const parsed = JSON.parse(extractJSON(res.text))

  return {
    paso1: {
      guia: parsed.guia,
      contexto: parsed.contexto,
      personajes: (parsed.personajes ?? []).map((p: Personaje) => ({ ...p, prompt: withDiptychInstruction(p.prompt) })),
      locaciones: parsed.locaciones,
      props: parsed.props,
      titulosSEO: parsed.titulosSEO,
      titulosMiniatura: parsed.titulosMiniatura,
      descripcion: parsed.descripcion,
      etiquetas: parsed.etiquetas,
      guion,
      guionAprobado: false,
    },
    usage: res.usage,
  }
}

// ── Modo Masivo: bulk idea generation ───────────────────────────────────────────────────────

export interface LoteIdeaRaw { titulo: string; idea: string }

/** One call, N distinct video premises — used by Modo Masivo to seed a batch of 50-200 short
 *  videos from a single conversation about tema/estilo/personajes. Each idea is a short,
 *  self-contained premise (not a full script) meant to be fed straight into generateScript. */
export async function generateBulkIdeas(
  tg: TextGenCfg,
  tema: string,
  cantidad: number,
  lang: Language
): Promise<{ ideas: LoteIdeaRaw[]; usage: TokenUsage }> {
  const l = langName[lang]
  const prompt = `You are a prolific short-video content strategist. Generate ${cantidad} DISTINCT video premises in ${l}, all inspired by this theme/direction:
"${tema}"

Each premise must be different from the others (different angle, twist, situation, or outcome) — never near-duplicates. Each one should be a short, concrete, self-contained story premise (2-4 sentences) ready to hand directly to a scriptwriter, not a full script itself.

Return ONLY a valid JSON array (no markdown), exactly ${cantidad} items:
[{"titulo": "short punchy title, max 8 words, in ${l}", "idea": "2-4 sentence premise in ${l}"}]`

  const maxTokens = Math.min(65536, Math.max(8192, cantidad * 120))
  const res = await textComplete(tg, { prompt, maxTokens })
  if (!res.text.trim()) throw emptyTextError(tg, res, 'ideas masivas')
  const ideas = JSON.parse(extractJSON(res.text)) as LoteIdeaRaw[]
  if (!Array.isArray(ideas) || !ideas.length) throw new Error('El modelo no devolvió ideas válidas')
  return { ideas, usage: res.usage }
}

export async function generateMiniaturaConcepts(
  tg: TextGenCfg,
  idea: string,
  customPrompt: string
): Promise<{ concepts: MiniaturaConcept[]; usage: TokenUsage }> {
  const resolvedPrompt = applyPromptVariables(customPrompt, idea, 0, 'es')

  const wrapperPrompt = `${resolvedPrompt}

IMPORTANT: Return your response as a valid JSON array (no markdown, no code blocks) with exactly 3 objects:
[
  {
    "numero": 1,
    "conceptoPsicologico": "...",
    "composicionVisual": "...",
    "paletaColores": "...",
    "prompt": "the full English image generation prompt here"
  }
]`

  const res = await textComplete(tg, { prompt: wrapperPrompt })
  return { concepts: JSON.parse(extractJSON(res.text)), usage: res.usage }
}

function buildVisualScriptPrompt(
  guion: string,
  personajes: Personaje[],
  duracionPorImagen: number,
  duracionTotal: number,
  lang: Language,
  aspectRatio: AspectRatio
): string {
  const l = langName[lang]
  const totalImages = Math.ceil(duracionTotal / duracionPorImagen)
  const isVertical = aspectRatio === '9:16'
  const ratioDesc = isVertical ? 'vertical 9:16 (portrait, mobile/short video)' : 'horizontal 16:9 (landscape, standard YouTube)'

  const personajesRef = personajes.map(p => `- ${p.nombre}: ${p.prompt}`).join('\n')

  return `You are a visual director. Convert this video script into exactly ${totalImages} image prompts for AI image generation. Generate ALL descriptions in ${l} but ALL image prompts in English (for best AI generation results).

VIDEO SCRIPT:
${guion}

CHARACTER REFERENCE PROMPTS (use these exact descriptions when characters appear):
${personajesRef}

REQUIREMENTS:
- Total video duration: ${duracionTotal} seconds
- Each image lasts: ${duracionPorImagen} seconds
- Total images needed: ${totalImages}
- Aspect ratio: ${ratioDesc}
- When a character from the reference list appears in a scene, include their EXACT prompt description to maintain visual consistency

Return ONLY a valid JSON array (no markdown):
[
  {
    "index": 1,
    "inicioSeg": 0,
    "finSeg": ${duracionPorImagen},
    "descripcion": "What happens in this scene (in ${l})",
    "prompt": "Detailed AI image generation prompt in English. Include: main subject, action, setting, lighting, camera angle, mood, style (cinematic/photorealistic/illustrated), technical specs like 'shot on Sony A7III', color palette. If characters appear, integrate their reference prompts. Format: ${ratioDesc} aspect ratio.",
    "personajesReferenciados": ["Character name if appears, else empty array"]
  }
]

Generate exactly ${totalImages} objects. Make prompts vivid, specific and cinematically compelling.`
}

export async function extractSceneBreakdown(
  tg: TextGenCfg,
  guion: string,
  totalImages: number,
  duracionPorImagen: number
): Promise<{ scenes: string[]; usage: TokenUsage }> {
  const prompt = `You are a cinematographer breaking down a video script into neutral visual scene descriptions.
For each scene describe ONLY what the CAMERA SEES: location, people present (by role/appearance, not name), actions, lighting, atmosphere.
Do NOT include dialogue, narration, emotional backstory, or dramatic content.
Write exactly ${totalImages} scene descriptions, one per line, numbered 1 to ${totalImages}.
Each line = what one ${duracionPorImagen}-second image needs. Max 40 words per line.

${CONTENT_SAFETY_RULE}

SCRIPT:
${guion}`

  const res = await textComplete(tg, { prompt, maxTokens: 8192 })

  const scenes = res.text
    .split('\n')
    .map(l => l.replace(/^\d+[\.\):\-]\s*/, '').trim())
    .filter(Boolean)

  return { scenes, usage: res.usage }
}

export async function generateVisualScriptBatch(
  tg: TextGenCfg,
  scenes: string[],
  personajes: Personaje[],
  duracionPorImagen: number,
  totalImages: number,
  lang: Language,
  aspectRatio: AspectRatio,
  startIdx: number,
  batchSize: number,
  estiloPromptSuffix = 'cinematic photorealistic, shot on Sony A7III, 8K ultra detail',
  assetContext = '',
  locaciones: Locacion[] = [],
  previousLocacion?: string,
  previousPrompt?: string
): Promise<{ imagenes: ImagenVisual[]; usage: TokenUsage }> {
  const l = langName[lang]
  const isVertical = aspectRatio === '9:16'
  const ratioDesc = isVertical ? 'vertical 9:16 (portrait, mobile)' : 'horizontal 16:9 (YouTube landscape)'

  const batchCount = Math.min(batchSize, totalImages - startIdx)
  const startSeg = startIdx * duracionPorImagen

  const batchScenes = scenes
    .slice(startIdx, startIdx + batchCount)
    .map((s, i) => `${startIdx + i + 1}. [${(startIdx + i) * duracionPorImagen}s–${(startIdx + i + 1) * duracionPorImagen}s] ${s}`)
    .join('\n')

  const characterBlock = personajes.length
    ? `CHARACTER VISUAL DESCRIPTIONS (embed full description when character appears in scene):\n` +
      personajes.map(p => `• ${p.nombre}: ${p.prompt}`).join('\n')
    : ''

  const protagonistaBatch = findProtagonista(personajes)

  const locationBlock = locaciones.length
    ? `\nLOCATION VISUAL DESCRIPTIONS (embed full description whenever a scene happens in that location, to keep the environment consistent):\n` +
      locaciones.map(loc => `• ${loc.nombre}: ${loc.prompt}`).join('\n')
    : ''

  const continuityLine = (previousLocacion
    ? `\nCONTINUITY: shot ${startIdx} (right before this batch) was set in "${previousLocacion}". Unless a scene explicitly says the story moves elsewhere, keep using that same location.`
    : '') + continuityAnchor(previousPrompt)

  const prompt = `You are a visual director creating detailed AI image generation prompts for a video.

VISUAL STYLE FOR ALL IMAGES: ${estiloPromptSuffix}

SCENES TO CONVERT (shots ${startIdx + 1}–${startIdx + batchCount} of ${totalImages}):
${batchScenes}

${characterBlock}${locationBlock}${continuityLine}${assetContext}

${CONTINUITY_DEFAULT_RULE}

${CONTENT_SAFETY_RULE}

REQUIREMENTS per prompt:
- Minimum 60 words per prompt
- Include: subject details, clothing/appearance, action, setting, background, lighting quality, camera angle, lens type, color grade, mood
- If a character appears: paste their FULL visual description above, adapted to the action
- Pick which location (from LOCATION VISUAL DESCRIPTIONS) each scene happens in and paste its FULL description into the prompt (setting, lighting, atmosphere, colors) so consecutive shots in the same location stay visually consistent. Do NOT invent a different environment for a scene that stays in the same place. Put the location name in "locacionReferenciada" (empty string if none applies).
- CONSISTENCY BETWEEN SHOTS: if a scene does not explicitly indicate the location changed, assume it is the SAME location as the previous shot and reuse its description.
- MULTI-CHARACTER SCENES: if 2+ characters are present in the same scene, the prompt MUST explicitly describe them TOGETHER in the same frame (e.g. "X standing beside Y", "X comforting Y who kneels nearby"), with their spatial relationship stated. Never drop a character that should be in frame — list every one of them in "personajesReferenciados".
- If a referenced asset has an @tag (shown as @name in ASSET REFERENCES), write that exact @tag inside the prompt right before its description (e.g. "@maria, a woman with...") AND keep the full description. This lets the user copy the tag.
- ALWAYS end every prompt with: "${estiloPromptSuffix}, ${ratioDesc}"
- "personajesReferenciados" MUST contain the EXACT "nombre" string from CHARACTER VISUAL DESCRIPTIONS above (copy verbatim, never invent generic labels like "adult male", "woman", "old man", etc.)
- PROTAGONIST/NARRATOR RULE: ${protagonistaBatch?.nombre ? `"${protagonistaBatch.nombre}" is the main on-screen protagonist. Whenever a scene shows the protagonist on screen (implicit first-person narration, "you/tú" direct address, or a clear personal action/reaction by them), include "${protagonistaBatch.nombre}" (exact name) in "personajesReferenciados" — never leave it empty or use a generic substitute in that case. Do NOT include him for pure voice-over narration with no visual subject.` : 'no protagonist defined for this project.'}
- VARIETY RULE: not every scene needs the protagonist. Only for CONCRETE factual/statistical/historical exposition (specific dates, numbers, comparisons, named external facts) with no personal action, illustrate the FACT itself (infographic-style graphic, map, close-up of the subject/product/quantity, comparison chart, historical scene) instead of repeating the current setting. Reflective/emotional/introspective narration is NOT this case — see CONTINUITY rule above.
- LANGUAGE OF ON-SCREEN TEXT: the prompt itself is written in English (for the image model), but any text that appears INSIDE the image — signs, labels, packaging, posters, infographic captions, subtitles, UI text — MUST be written out verbatim in ${l}, never in English, since the video's audience speaks ${l}. When the prompt calls for a sign/label/graphic with text, spell out the actual ${l} words to render (e.g. describe a package labeled with its ${l} name), don't leave the wording in English or unspecified.
- ${NO_INVENTED_TEXT_RULE}

Return ONLY a valid JSON array with exactly ${batchCount} objects (no markdown, no extra text):
[{"index":${startIdx + 1},"inicioSeg":${startSeg},"finSeg":${startSeg + duracionPorImagen},"descripcion":"scene in ${l}","prompt":"DETAILED English prompt min 60 words","personajesReferenciados":["name if appears"],"locacionReferenciada":"location name if applies, else empty string"}]`

  const res = await textComplete(tg, {
    prompt,
    maxTokens: 16384,
    system: 'Return ONLY valid JSON array. No markdown fences. No explanation.',
  })
  if (!res.text.trim()) throw emptyTextError(tg, res, `batch ${startIdx + 1}–${startIdx + batchCount}`)

  const parsed = JSON.parse(extractJSON(res.text))
  return {
    imagenes: parsed.map((item: ImagenVisual) => ({
      ...item,
      imagenGenerada: false,
      nombreArchivo: undefined,
    })),
    usage: res.usage,
  }
}

// ── PAUSE-BASED VISUAL SCRIPT ────────────────────────────────────────────────

const NARRATION_WPS = 130 / 60 // words per second at 130 wpm
const MIN_SHOT_DUR = 1.5
const MAX_SHOT_DUR = 8

export interface PauseShot {
  index: number
  linea: string
  inicioSeg: number
  finSeg: number
  duracion: number
  wordCount: number
}

export function splitGuionByPauses(guion: string): PauseShot[] {
  // Split by line breaks first, then by sentence endings within each line
  const shots: PauseShot[] = []
  let globalTime = 0
  let idx = 1

  const paragraphs = guion.split(/\n+/).map(l => l.trim()).filter(Boolean)

  for (const para of paragraphs) {
    // Split sentences within paragraph
    const sentences = para
      .split(/(?<=[.!?…])\s+|(?<=\.{3})\s*/)
      .map(s => s.trim())
      .filter(Boolean)

    for (const sentence of sentences) {
      const words = sentence.trim().split(/\s+/).filter(Boolean).length
      // Base duration from reading speed
      let dur = Math.max(MIN_SHOT_DUR, words / NARRATION_WPS)
      // Dramatic pause bonus for very short lines (≤4 words = punch line)
      if (words <= 4) dur += 0.8
      // Cap
      dur = Math.min(MAX_SHOT_DUR, Math.round(dur * 10) / 10)

      shots.push({
        index: idx++,
        linea: sentence,
        inicioSeg: Math.round(globalTime * 10) / 10,
        finSeg: Math.round((globalTime + dur) * 10) / 10,
        duracion: dur,
        wordCount: words,
      })
      globalTime += dur
    }
  }

  return shots
}

// ── VEO S: fixed ~8s fragments (unlike splitGuionByPauses' per-sentence shots) ──────────────

/** VEO S clips are a FIXED 8 seconds (the external video tool exports 8s clips, and the
 *  narration voice is slower than 130wpm), so each fragment's narration must fit comfortably:
 *  max ~13 words. This rewrites a script into short full-stop sentences of ≤13 words each —
 *  same words, same content, only re-punctuated at natural pause points (commas, connectors) —
 *  so the fragmenter can then map one sentence to one 8s clip without ever splitting mid-idea. */
// Keeps each call's input (and therefore expected output, since this task reproduces the guion
// near-verbatim) comfortably under DeepSeek's 8192-token output cap — a single call asking the
// model to re-punctuate an ENTIRE long-form guion needs roughly as much output as input, and for
// longer guiones (a several-minute VEO S/Continuidad project) that blew past the cap, coming back
// truncated (finishReason:'length') with often NO usable text at all, not even a partial answer.
const REESCRIBIR_CHUNK_CHARS = 6000

export async function reescribirGuionVeoS(
  tg: TextGenCfg,
  guion: string,
  lang: Language,
  maxPalabras = 13
): Promise<{ guion: string; usage: TokenUsage }> {
  if (guion.length <= REESCRIBIR_CHUNK_CHARS) {
    return reescribirGuionChunk(tg, guion, lang, maxPalabras)
  }

  // Split on paragraph boundaries (never mid-sentence) into chunks under the safe threshold,
  // rewrite each independently, then concatenate — same net result as one big call, just never
  // asks the model for more output than it can reliably deliver in one response.
  const paragraphs = guion.split(/\n+/)
  const chunks: string[] = []
  let current = ''
  for (const p of paragraphs) {
    if (current && current.length + p.length + 1 > REESCRIBIR_CHUNK_CHARS) { chunks.push(current); current = p }
    else current = current ? `${current}\n${p}` : p
  }
  if (current) chunks.push(current)

  let combined = ''
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 }
  for (const chunk of chunks) {
    const rw = await reescribirGuionChunk(tg, chunk, lang, maxPalabras)
    combined += (combined ? '\n' : '') + rw.guion
    usage.inputTokens += rw.usage.inputTokens
    usage.outputTokens += rw.usage.outputTokens
  }
  return { guion: combined, usage }
}

async function reescribirGuionChunk(
  tg: TextGenCfg,
  guion: string,
  lang: Language,
  maxPalabras: number
): Promise<{ guion: string; usage: TokenUsage }> {
  const prompt = `Reescribe la puntuación de este guion narrado (idioma: ${langName[lang]}) para que TODAS las oraciones tengan MÁXIMO ${maxPalabras} palabras.

REGLAS ESTRICTAS:
- NO cambies, agregues, quites ni reordenes NINGUNA palabra. Mismo texto exacto, solo re-puntuado.
- Divide las oraciones largas en los puntos de pausa naturales (comas, conectores como "y", "pero", "que", "mientras") convirtiéndolos en puntos.
- Cada oración resultante debe poder leerse en voz alta con sentido propio — no cortes a mitad de una idea si hay un punto de corte mejor unas palabras antes o después.
- Si una oración ya tiene ${maxPalabras} palabras o menos, déjala igual.
- Devuelve SOLO el guion re-puntuado, sin comentarios, sin títulos, sin explicaciones.
- NO agregues formato markdown (nada de **negrita**, *cursiva*, _guiones bajos_, # encabezados, comillas invertidas).

GUION:
${guion}`

  const res = await textComplete(tg, {
    prompt,
    maxTokens: Math.min(65536, Math.max(8192, guion.length * 3)),
    system: 'Devuelve únicamente el texto del guion re-puntuado. Nada más.',
  })
  // DeepSeek's reasoning models can burn the ENTIRE 8192-token output cap on hidden "thinking"
  // tokens before writing any visible answer — this varies call to call, so even a chunk that
  // fit fine under REESCRIBIR_CHUNK_CHARS can occasionally come back with finishReason:'length'
  // and NO usable text at all. Previously this was a hard failure: clicking "Reintentar" re-sent
  // the exact same input and failed identically forever. Now: bisect the chunk at the nearest
  // paragraph/sentence boundary and retry each half independently — less material tends to need
  // less reasoning, and the recursion bottoms out once a chunk is too small to split further.
  const truncado = res.finishReason === 'MAX_TOKENS' || res.finishReason === 'length'
  if ((truncado || !res.text.trim()) && guion.length > 200) {
    return reescribirGuionMitad(tg, guion, lang, maxPalabras)
  }
  if (!res.text.trim()) throw emptyTextError(tg, res, 'reescribir guion VEO S')
  // The model reliably splits SOME long sentences but often leaves others untouched (verified
  // with a real run: two 30+ word sentences came back unchanged). Enforce the cap
  // deterministically: any sentence still over the limit gets mechanically split at the comma
  // (or connector word) closest to its middle, recursively, so the guarantee doesn't depend on
  // model compliance.
  return { guion: forzarFrasesCortas(stripMarkdownSymbols(res.text.trim()), maxPalabras), usage: res.usage }
}

/** Splits a chunk in half (nearest paragraph break, falling back to nearest sentence end, then
 *  a plain midpoint) and re-runs reescribirGuionChunk on each half independently — see the
 *  truncation-recovery comment above. */
async function reescribirGuionMitad(
  tg: TextGenCfg, guion: string, lang: Language, maxPalabras: number
): Promise<{ guion: string; usage: TokenUsage }> {
  const mid = Math.floor(guion.length / 2)
  let cut = guion.lastIndexOf('\n', mid)
  if (cut < guion.length * 0.15) cut = guion.lastIndexOf('. ', mid) + 1
  if (cut < guion.length * 0.15) cut = mid
  const primera = guion.slice(0, cut).trim()
  const segunda = guion.slice(cut).trim()
  if (!primera || !segunda) throw new Error('No se pudo re-puntuar el guion: DeepSeek no devuelve texto ni dividiendo el bloque. Probá cambiando a Gemini en Configuración → APIs.')

  const [a, b] = await Promise.all([
    reescribirGuionChunk(tg, primera, lang, maxPalabras),
    reescribirGuionChunk(tg, segunda, lang, maxPalabras),
  ])
  return {
    guion: `${a.guion}\n${b.guion}`,
    usage: { inputTokens: a.usage.inputTokens + b.usage.inputTokens, outputTokens: a.usage.outputTokens + b.usage.outputTokens },
  }
}

const CONECTORES = new Set(['y', 'pero', 'que', 'mientras', 'porque', 'cuando', 'donde', 'aunque', 'e', 'o', 'and', 'but', 'while', 'because', 'when', 'where'])

/** Deterministic enforcement of the ≤maxPalabras sentence cap: split any longer sentence at the
 *  comma nearest its midpoint (falling back to a connector word, then a plain word boundary),
 *  recursing until every resulting sentence fits. Words are never changed — only punctuation. */
export function forzarFrasesCortas(guion: string, maxPalabras = 13): string {
  function splitSentence(sentence: string): string[] {
    const words = sentence.trim().split(/\s+/).filter(Boolean)
    if (words.length <= maxPalabras) return [sentence.trim()]

    // Break into natural clauses at every comma/semicolon (and before connector words), then
    // greedily pack whole clauses into ≤maxPalabras groups — this keeps every cut on a natural
    // pause instead of mid-noun-phrase.
    const clauses: string[][] = []
    let cur: string[] = []
    for (let i = 0; i < words.length; i++) {
      cur.push(words[i])
      const endsClause = /[,;:]$/.test(words[i])
      const nextIsConnector = CONECTORES.has(words[i + 1]?.toLowerCase().replace(/[^a-záéíóúüñ]/gi, '') ?? '')
      if ((endsClause || nextIsConnector) && cur.length >= 3 && (words.length - i - 1) >= 3) {
        clauses.push(cur)
        cur = []
      }
    }
    if (cur.length) clauses.push(cur)

    // Pack clauses greedily; a single clause longer than the cap gets hard-split at the midpoint.
    const groups: string[][] = []
    let group: string[] = []
    for (const clause of clauses) {
      if (clause.length > maxPalabras) {
        if (group.length) { groups.push(group); group = [] }
        // hard-split oversized clause into even chunks under the cap
        const parts = Math.ceil(clause.length / maxPalabras)
        const per = Math.ceil(clause.length / parts)
        for (let i = 0; i < clause.length; i += per) groups.push(clause.slice(i, i + per))
        continue
      }
      if (group.length + clause.length > maxPalabras) { groups.push(group); group = [...clause] }
      else { group.push(...clause) }
    }
    if (group.length) groups.push(group)

    return groups.map((g, i) => {
      let text = g.join(' ').replace(/[,;:]$/, '')
      if (!/[.!?…]$/.test(text)) text += '.'
      if (i > 0) text = text.charAt(0).toUpperCase() + text.slice(1)
      return text
    })
  }

  return guion
    .split(/\n+/)
    .map(para => para
      .split(/(?<=[.!?…])\s+/)
      .map(s => s.trim())
      .filter(Boolean)
      .flatMap(splitSentence)
      .join(' '))
    .filter(Boolean)
    .join('\n\n')
}

/** Group the sentence-level pieces from splitGuionByPauses into fixed ~targetSec (±marginSec)
 *  fragments for the VEO S pipeline — each fragment becomes one externally-generated video clip,
 *  so it needs a real target duration, not one clip per sentence. Never splits a sentence. */
export function splitGuionIntoFragmentosVeoS(guion: string, targetSec = 8, marginSec = 3, maxPalabras = 13): PauseShot[] {
  const sentences = splitGuionByPauses(guion)
  const maxSec = targetSec + marginSec
  const fragments: PauseShot[] = []
  let current: PauseShot[] = []
  let fragStart = 0
  let currentWords = 0

  function flush() {
    if (!current.length) return
    const linea = current.map(s => s.linea).join(' ')
    const finSeg = current[current.length - 1].finSeg
    const wordCount = current.reduce((a, s) => a + s.wordCount, 0)
    fragments.push({
      index: fragments.length + 1,
      linea,
      inicioSeg: fragStart,
      finSeg,
      duracion: Math.round((finSeg - fragStart) * 10) / 10,
      wordCount,
    })
    current = []
  }

  for (const s of sentences) {
    if (current.length === 0) { current = [s]; fragStart = s.inicioSeg; currentWords = s.wordCount; continue }
    const span = s.finSeg - fragStart
    // Cap by WORD COUNT too, not just estimated seconds — the narration voice can be slower
    // than the 130wpm estimate, and each clip is a fixed 8s, so a fragment must never exceed
    // ~13 words regardless of what the time math says.
    if (span <= maxSec && currentWords + s.wordCount <= maxPalabras) { current.push(s); currentWords += s.wordCount }
    else { flush(); current = [s]; fragStart = s.inicioSeg; currentWords = s.wordCount }
  }
  flush()
  return mergeShortFragments(fragments, maxSec, maxPalabras)
}

// The greedy packer above can strand a short sentence alone in its own 8s plano purely due to
// ordering — e.g. a 13-word sentence fills a fragment exactly, so the next (short) sentence can't
// join it and starts a new one by itself, even though it would have fit comfortably combined
// with either neighbor. A lone 3-4 word plano reads as underdeveloped on an 8s clip (barely
// anything said, camera holding on ~nothing). This pass folds any noticeably short fragment into
// whichever neighbor it fits into (by duration AND word count), re-numbering afterward.
function mergeShortFragments(fragments: PauseShot[], maxSec: number, maxPalabras: number): PauseShot[] {
  const MIN_WORDS = Math.max(4, Math.ceil(maxPalabras * 0.4))
  const result = [...fragments]
  for (let i = 0; i < result.length; i++) {
    if (result[i].wordCount >= MIN_WORDS) continue
    if (i > 0) {
      const merged = mergeTwo(result[i - 1], result[i])
      if (merged.finSeg - merged.inicioSeg <= maxSec && merged.wordCount <= maxPalabras) {
        result.splice(i - 1, 2, merged)
        i -= 1
        continue
      }
    }
    if (i < result.length - 1) {
      const merged = mergeTwo(result[i], result[i + 1])
      if (merged.finSeg - merged.inicioSeg <= maxSec && merged.wordCount <= maxPalabras) {
        result.splice(i, 2, merged)
        i -= 1
      }
    }
  }
  return result.map((f, idx) => ({ ...f, index: idx + 1 }))
}

function mergeTwo(a: PauseShot, b: PauseShot): PauseShot {
  return {
    index: a.index,
    linea: `${a.linea} ${b.linea}`,
    inicioSeg: a.inicioSeg,
    finSeg: b.finSeg,
    duracion: Math.round((b.finSeg - a.inicioSeg) * 10) / 10,
    wordCount: a.wordCount + b.wordCount,
  }
}

// ── Modo Drama: screenplay parser + per-scene CUT prompts ──────────────────────────────────
// Drama's guion is a real screenplay (ESCENA/ACCIÓN/DIÁLOGO tagged lines, see guionFieldDrama
// above) instead of narration prose — the tags themselves make splitting into fragments a plain
// deterministic parse, no extra AI call needed (unlike splitGuionIntoFragmentosVeoS above, which
// has to infer sentence/word boundaries from free-form prose).

export interface DramaFragmentoRaw {
  index: number
  linea: string
  escena: string
  tipoBeat: 'accion' | 'dialogo' | 'mixed'
  personajeHabla?: string
  duracion: number
  wordCount: number
}

const ESCENA_RE = /^ESCENA\s+\d+\s*[—-]\s*(.+)$/i
const ACCION_RE = /^ACCI[ÓO]N\s*:\s*(.+)$/i
// The @ before the name is how the screenplay itself shows which @tag each personaje maps to
// (matches the @tag used later in video prompts) — optional in the regex so a guion written or
// edited without it still parses fine.
const DIALOGO_RE = /^DI[ÁA]LOGO\s*\(@?([^)]+)\)\s*:\s*(.+)$/i

interface RawBeat {
  texto: string
  escena: string
  tipoBeat: 'accion' | 'dialogo'
  personajeHabla?: string
  wordCount: number
}

// Packing caps: ACCIÓN lines don't consume spoken time (Drama has no separate narration — Veo
// only bakes voice for DIÁLOGO), so they're free to combine into a plano at essentially no cost.
// DIÁLOGO lines DO cost real spoken seconds, so the combined dialogue word count in one plano is
// capped the same way VEO S caps narration per 8s clip. MAX_BEATS_POR_PLANO guards against a
// nonsensical wall of tiny beats all landing in one plano even when the word-count math allows it.
const MAX_DIALOGO_PALABRAS = 13
const MAX_BEATS_POR_PLANO = 4

/** Up to 8s per plano, action AND dialogue beats packed together whenever they actually fit —
 *  e.g. "Juan entra y ve la foto" + "Juan la levanta, sorprendido" + "Juan: ¿Qué hace esto aquí?"
 *  can all live in ONE 8s clip instead of three separate near-empty ones. Never merges across a
 *  scene boundary (lighting/location changes there). A single beat that's already dialogue-heavy
 *  on its own (near the word cap) simply gets its own plano, same as before. */
export function splitGuionDrama(guion: string): DramaFragmentoRaw[] {
  const rawBeats: RawBeat[] = []
  let escenaActual = ''
  for (const rawLine of guion.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const escenaMatch = line.match(ESCENA_RE)
    if (escenaMatch) { escenaActual = escenaMatch[1].trim(); continue }
    const accionMatch = line.match(ACCION_RE)
    if (accionMatch) {
      const texto = accionMatch[1].trim()
      rawBeats.push({ texto, escena: escenaActual, tipoBeat: 'accion', wordCount: texto.split(/\s+/).filter(Boolean).length })
      continue
    }
    const dialogoMatch = line.match(DIALOGO_RE)
    if (dialogoMatch) {
      const personaje = dialogoMatch[1].trim()
      const texto = dialogoMatch[2].trim()
      rawBeats.push({ texto, escena: escenaActual, tipoBeat: 'dialogo', personajeHabla: personaje, wordCount: texto.split(/\s+/).filter(Boolean).length })
    }
    // Any other line (stray heading text, blank preamble) is silently ignored — the model is
    // instructed to only ever emit ESCENA/ACCIÓN/DIÁLOGO lines, so this is just tolerance for
    // the occasional stray comment line.
  }

  const fragmentos: DramaFragmentoRaw[] = []
  let current: RawBeat[] = []
  let currentDialogoWords = 0

  function flush() {
    if (!current.length) return
    const single = current.length === 1 ? current[0] : null
    const linea = single
      ? single.texto
      : current.map(b => b.tipoBeat === 'dialogo' ? `DIÁLOGO (@${b.personajeHabla}): ${b.texto}` : `ACCIÓN: ${b.texto}`).join('\n')
    fragmentos.push({
      index: fragmentos.length + 1,
      linea,
      escena: current[0].escena,
      tipoBeat: single ? single.tipoBeat : 'mixed',
      personajeHabla: single?.personajeHabla,
      duracion: 8,
      wordCount: current.reduce((a, b) => a + b.wordCount, 0),
    })
    current = []
    currentDialogoWords = 0
  }

  for (const b of rawBeats) {
    if (current.length === 0) {
      current = [b]
      currentDialogoWords = b.tipoBeat === 'dialogo' ? b.wordCount : 0
      continue
    }
    const sceneChanged = current[0].escena !== b.escena
    const nextDialogoWords = currentDialogoWords + (b.tipoBeat === 'dialogo' ? b.wordCount : 0)
    const wouldExceed = nextDialogoWords > MAX_DIALOGO_PALABRAS || current.length >= MAX_BEATS_POR_PLANO
    if (sceneChanged || wouldExceed) {
      flush()
      current = [b]
      currentDialogoWords = b.tipoBeat === 'dialogo' ? b.wordCount : 0
      continue
    }
    current.push(b)
    currentDialogoWords = nextDialogoWords
  }
  flush()
  return fragmentos
}

/** One LLM call per scene — locks the scene's own lighting/palette/environment "look" once (so
 *  every beat in that scene reads as the same place/time), then writes one full CUT-style video
 *  prompt per beat, adapting lens/framing/movement to what's actually happening in that specific
 *  beat. Dialogue beats get the exact line quoted with the spoken language stated explicitly
 *  (Veo 3.1 bakes the voice performance into the generated video from that instruction). */
// Strips everything except letters/digits (accents included) before collapsing whitespace to
// underscores — a locación/personaje name with quotes, apostrophes or punctuation (e.g. a
// place named "El Secreto") used to leak those symbols straight into the @tag, which broke
// clean @tag parsing downstream (Veo consistency, the automation program reading prompts).
function slugTag(nombre: string): string {
  return nombre.toLowerCase().replace(/[^a-z0-9áéíóúüñ\s]/gi, '').trim().replace(/\s+/g, '_')
}

export async function generateDramaScenePrompts(
  tg: TextGenCfg,
  escena: string,
  beats: { tipoBeat: 'accion' | 'dialogo' | 'mixed'; personajeHabla?: string; linea: string }[],
  personajes: Personaje[],
  locaciones: Locacion[],
  lang: Language,
  estiloGuia: string,
  aspectRatio: AspectRatio,
  contexto?: string
): Promise<{ prompts: string[]; usage: TokenUsage }> {
  const l = langName[lang]
  const isVertical = aspectRatio === '9:16'
  const ratioDesc = isVertical ? 'vertical 9:16 (portrait)' : 'horizontal 16:9 (landscape)'

  // A 'mixed' beat's own linea already embeds "DIÁLOGO (@nombre): ..." for each of its packed
  // dialogue lines — pull those names out too, since personajeHabla is unset for mixed beats.
  const beatsInScene = beats.map(b => b.tipoBeat === 'dialogo' ? (b.personajeHabla ?? '') : b.linea).join(' ')
  const personajesEnEscena = personajes.filter(p => beatsInScene.toLowerCase().includes(p.nombre.toLowerCase()) || detectCharacters(beatsInScene, personajes).includes(p))
  const locacionEnEscena = detectLocations(escena, locaciones)[0]

  const personajesRef = (personajesEnEscena.length ? personajesEnEscena : personajes).map(p => `@${slugTag(p.nombre)} — ${p.prompt}`).join('\n')
  const locacionRef = locacionEnEscena
    ? `@${slugTag(locacionEnEscena.nombre)} — ${locacionEnEscena.prompt}`
    : escena

  const beatsList = beats.map((b, i) => b.tipoBeat === 'dialogo'
    ? `BEAT ${i + 1} — DIÁLOGO (${b.personajeHabla}, speaking in ${l}): "${b.linea}"`
    : b.tipoBeat === 'mixed'
      // Already pre-tagged ("ACCIÓN: ...\nDIÁLOGO (@nombre): ...") by splitGuionDrama's packer —
      // several small consecutive beats bundled into ONE 8s plano because none of them alone
      // needed a full clip. Cover ALL of them, not just the first line.
      ? `BEAT ${i + 1} (MULTIPLE beats packed into this ONE 8s plano — cover ALL of the lines below across its CUT(s), don't just address the first one):\n${b.linea}`
      : `BEAT ${i + 1} — ACCIÓN: ${b.linea}`
  ).join('\n')

  const primerPersonajeTag = personajesEnEscena[0] ? slugTag(personajesEnEscena[0].nombre) : 'nombre'

  const prompt = `You are a cinematographer writing Veo-3.1-style video generation prompts (the platform BAKES the character's spoken voice/lip-sync directly into the generated clip from the dialogue text you give it — there is no separate audio step). Write everything in English except quoted dialogue lines, which must stay in ${l} exactly as given (and explicitly state the language they're spoken in, e.g. "speaking in ${l}").

VISUAL STYLE GUIDE for this whole project (adapt the VALUES to this specific scene — different location/time of day changes what light/color/mood you fill in — but keep every one of the section labels below, never drop or merge them):
${estiloGuia}
${contexto ? `\nCONTEXT (the whole video's setting/era/subject — keep every scene, character, prop, and background element consistent with THIS, especially anything generic/unnamed like soldiers, crowds, animals, vehicles that isn't a specifically named personaje/locación): ${contexto}\n` : ''}
SCENE: ${escena}
CHARACTERS AVAILABLE (use their @tag + full description when they appear):
${personajesRef}
LOCATION:
${locacionRef}

STEP 1 — Lock down ONE "look" for this whole scene as a technical block with EXACTLY these labeled lines (fill in real values consistent with the style guide above and this scene's location/time of day — do not leave any label out, do not rename them):
Format: <aspect ratio + framing>
Style: <film stock / rendering look>
Lighting: <light sources, direction, mood>
Color: <60:30:10 dominant/secondary/accent palette>
Camera: <lens family, optical character, grain/flare/distortion traits>
Skin: <realism level>
Acting: <performance direction>
Physics: <realism constraints>
Composition: <framing rules>
Continuity: <consistency rule across cuts>
Technical: <fps, resolution, motion quality>
Audio: <what's audible — SFX/dialogue/music policy>
This EXACT block (word for word) gets repeated at the top of every single beat's prompt below — it never changes within this scene, so lock in real, specific values now.

STEP 2 — Then, for each beat, write the CHARACTERS/SCENE/CUT portion only (the look block above is added separately, don't repeat it yourself): reference characters/scene by @tag, then one or more CUTs in "CUT 1 — <framing>, <lens>, <camera move>:\\n<action/dialogue>" format.

A beat's 8 seconds does NOT have to be one static shot — split it into 2-3 quick CUTs (e.g. wide reveal then a push to a reaction, or over-the-shoulder alternating between two speakers) whenever that reads better than holding one static frame the whole time, exactly like real film editing. ALL the CUTs of one beat TOGETHER must still fit inside that same fixed 8 seconds — each CUT is quick (roughly 2-4s), never write a CUT that implies a longer shot on its own, and never use multi-CUT just because you can — only when the beat genuinely benefits from it (a real cut to a reaction, a genuine change of angle mid-line). Plenty of beats are perfectly served by ONE continuous CUT — don't force a split where there's nothing to cut to. When a beat naturally plays better as ONE continuous CUT instead (a single held reaction, a long take), that's fine too — but then pack that one CUT with as much spoken dialogue/acting as the beat's own line actually contains, don't pad it with silent description. Never invent new plot content beyond what the beat says, and every CUT (whether 1 or several) must stay inside the SAME locked scene look — same set, same lighting, same time of day, no drift.

Some beats below are marked MULTIPLE beats packed into one plano — this means the screenplay had several small consecutive action/dialogue lines that together still comfortably fit in 8 seconds (e.g. "she enters, sees the letter" + "she picks it up" + a short line of dialogue). Use CUTs to cover ALL of them in sequence within that single 8s clip — don't drop any, and don't invent a fourth thing beyond what's actually listed.

@TAGS MUST STAY EXACTLY AS GIVEN ABOVE — plain lowercase letters/numbers/underscores only, copy them character-for-character (e.g. @${primerPersonajeTag}). NEVER add quotes, apostrophes, punctuation, or any other symbol around or inside an @tag, even if the character or location's own name contains one — a tag has to parse cleanly for the automation tool reading these prompts.

${beatsList}

Format: ${ratioDesc}.

Return ONLY valid JSON (no markdown): {"look": "the technical block from STEP 1, as one string with real \\n line breaks between the 12 labeled lines", "prompts": ["CHARACTERS/SCENE/CUT portion only for beat 1 (no look block)", "...for beat 2", ...]}
The "prompts" array MUST have exactly ${beats.length} items, in the same order as the beats above.`

  const res = await textComplete(tg, { prompt, maxTokens: Math.max(4096, beats.length * 700) })
  if (!res.text.trim()) throw emptyTextError(tg, res, 'drama prompts')
  const parsed = JSON.parse(extractJSON(res.text)) as { look: string; prompts: string[] }
  if (!Array.isArray(parsed.prompts) || parsed.prompts.length !== beats.length) {
    throw new Error(`El modelo devolvió ${parsed.prompts?.length ?? 0} prompts para ${beats.length} planos de la escena "${escena}"`)
  }
  // Concatenated in code, not left to the model to repeat — guarantees the technical block is
  // always present verbatim in every single beat's prompt, never silently dropped or paraphrased
  // away the way asking the model to "remember to include it every time" turned out to be.
  // Collapsed to a single paragraph (real line breaks → spaces): the model writes the look block
  // and CUTs with real \n between labeled lines for readability while it's reasoning, but the
  // final prompt that gets pasted into Veo Studio should read as one continuous block, not a
  // wall of separate lines with gaps between them.
  const lookBlock = parsed.look.trim().replace(/\s*\n+\s*/g, ' ')
  const prompts = parsed.prompts.map(p => `${lookBlock} ${p.trim().replace(/\s*\n+\s*/g, ' ')}`)
  return { prompts, usage: res.usage }
}

function detectCameraAngle(wordCount: number): string {
  if (wordCount <= 3) return 'extreme close-up shot, ECU, tight face or object fill frame'
  if (wordCount <= 7) return 'close-up shot, CU, face or hands centered'
  if (wordCount <= 14) return 'medium close-up shot, MCU, shoulders and face visible'
  return 'medium shot, MS, subject from waist up, environment visible'
}

// Some projects define a voice-over-only "Narrador" as personajes[0] — it never appears on
// screen (prompt/descripcion says so explicitly), so it must NOT be used as the visual anchor.
// The real on-screen protagonist is the first character that actually has a visual presence.
function isVoiceOverOnly(p: Personaje): boolean {
  const text = `${p.descripcion ?? ''} ${p.prompt ?? ''}`.toLowerCase()
  return /no aparece en pantalla|voice-?over|not applicable|no visible en pantalla|sin imagen|solo voz/.test(text)
}

function findProtagonista(personajes: Personaje[]): Personaje | undefined {
  return personajes.find(p => !isVoiceOverOnly(p)) ?? personajes[0]
}

// Direct-address / personal-narrative markers — lines like these are actually about the
// protagonist being on screen, so plain substring matching on their name (which almost never
// fires, since narration rarely says the name) needs a fallback. Lines WITHOUT these markers
// are typically factual/statistical/historical exposition with no depicted person — those should
// NOT force the protagonist in, or every shot ends up as "him standing in the supermarket" even
// for a line like "la leche de cabra requiere 1200 litros de agua".
const PERSONAL_NARRATIVE_RE = /\b(tú|tu|imagina|caminas|te (preguntas|detienes|acercas|diriges)|frente a ti|ves|miras|piensas|reflexiona|tomas|sostienes|pasas de largo)\b/i

function detectCharacters(linea: string, personajes: Personaje[]): Personaje[] {
  const lower = linea.toLowerCase()
  const matched = personajes.filter(p => lower.includes(p.nombre.toLowerCase()))
  if (matched.length === 0 && PERSONAL_NARRATIVE_RE.test(linea)) {
    const protagonista = findProtagonista(personajes)
    if (protagonista) matched.push(protagonista)
  }
  return matched
}

function detectLocations(linea: string, locaciones: Locacion[]): Locacion[] {
  const lower = linea.toLowerCase()
  return locaciones.filter(loc => lower.includes(loc.nombre.toLowerCase()))
}

export async function generateVisualScriptByPauses(
  tg: TextGenCfg,
  guion: string,
  personajes: Personaje[],
  lang: Language,
  aspectRatio: AspectRatio,
  estiloPromptSuffix = 'cinematic photorealistic, shot on Sony A7III, 8K ultra detail',
  precomputedShots?: PauseShot[],
  assetContext = '',
  locaciones: Locacion[] = []
): Promise<{ imagenes: ImagenVisual[]; shots: PauseShot[]; usage: TokenUsage }> {
  const l = langName[lang]
  const isVertical = aspectRatio === '9:16'
  const ratioDesc = isVertical ? 'vertical 9:16 (portrait, mobile)' : 'horizontal 16:9 (YouTube landscape)'
  const shots = precomputedShots ?? splitGuionByPauses(guion)
  const totalShots = shots.length

  // Batch by BATCH_SIZE — small to avoid Gemini JSON truncation
  const BATCH = 8
  const batches = Math.ceil(totalShots / BATCH)
  const allImagenes: ImagenVisual[] = []
  let totalUsage: TokenUsage = { inputTokens: 0, outputTokens: 0 }
  let lastLocacion: Locacion | undefined // carried across batches for continuity
  let lastPrompt: string | undefined // last shot's own generated prompt, carried across batches

  for (let b = 0; b < batches; b++) {
    const batch = shots.slice(b * BATCH, (b + 1) * BATCH)

    const sceneList = batch.map(shot => {
      const chars = detectCharacters(shot.linea, personajes)
      const detectedLocs = detectLocations(shot.linea, locaciones)
      if (detectedLocs.length) lastLocacion = detectedLocs[0]
      const angle = detectCameraAngle(shot.wordCount)
      const charBlock = chars.length
        ? `CHARACTERS IN SCENE: ${chars.map(c => `${c.nombre}: ${c.prompt}`).join(' | ')}`
        : ''
      const locBlock = lastLocacion
        ? `LOCATION: ${lastLocacion.nombre}: ${lastLocacion.prompt}`
        : ''
      return `SHOT ${shot.index} [${shot.inicioSeg}s–${shot.finSeg}s, ${shot.duracion}s, ${shot.wordCount} words]:
NARRATION: "${shot.linea}"
CAMERA: ${angle}
${charBlock}
${locBlock}`
    }).join('\n\n')

    const prompt = `You are a visual director creating AI image generation prompts for a narrative video.

VISUAL STYLE: ${estiloPromptSuffix}
${assetContext}
${continuityAnchor(lastPrompt)}
${sceneList}

${CONTINUITY_DEFAULT_RULE}

${CONTENT_SAFETY_RULE}

For each shot above, create a detailed image generation prompt that:
- Visually represents what the narration describes
- Uses the EXACT camera angle specified
- Embeds the FULL character visual description when characters are listed
- Embeds the FULL LOCATION description when one is listed, so the environment (setting, lighting, atmosphere, colors) stays consistent across consecutive shots in the same place. Put that location's name in "locacionReferenciada" (empty string if none applies)
- MULTI-CHARACTER SHOTS: if 2+ characters are listed for the same shot, explicitly describe them TOGETHER in frame with their spatial relationship (e.g. "X standing beside Y"). Never drop a listed character — include all of them in "personajesReferenciados"
- If a referenced asset has an @tag (shown as @name in ASSET REFERENCES), write that exact @tag inside the prompt right before its description (e.g. "@maria, a woman with...") AND keep the full description, so the user can copy the tag
- Minimum 60 words per prompt
- Adapts composition to shot duration (short shots = simple focused composition, longer = richer environment)
- ALWAYS ends with: "${estiloPromptSuffix}, ${ratioDesc}"
- "personajesReferenciados" MUST contain the EXACT "nombre" string listed in CHARACTERS IN SCENE (copy verbatim, never a generic label like "adult male"/"woman"/"old man")
- VARIETY RULE: not every shot needs the protagonist on screen. Only for CONCRETE factual/statistical/historical exposition (specific dates, numbers, comparisons, named external facts) with no personal action, illustrate the FACT itself with a fitting visual (an infographic-style graphic, a map, a close-up of the subject/quantity being discussed, a comparison chart, a historical scene) instead of the current setting. Reflective/emotional/introspective narration is NOT this case — see CONTINUITY rule above; keep the same ongoing scene for it.
- LANGUAGE OF ON-SCREEN TEXT: the prompt itself is written in English (for the image model), but any text that appears INSIDE the image — signs, labels, packaging, posters, infographic captions, subtitles, UI text — MUST be written out verbatim in ${l}, never in English, since the video's audience speaks ${l}. When the prompt calls for a sign/label/graphic with text, spell out the actual ${l} words to render, don't leave the wording in English or unspecified.
- ${NO_INVENTED_TEXT_RULE}`

    const responseSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'number' },
          inicioSeg: { type: 'number' },
          finSeg: { type: 'number' },
          descripcion: { type: 'string' },
          prompt: { type: 'string' },
          personajesReferenciados: { type: 'array', items: { type: 'string' } },
          locacionReferenciada: { type: 'string' },
        },
        required: ['index', 'inicioSeg', 'finSeg', 'descripcion', 'prompt', 'personajesReferenciados'],
      },
    }

    // DeepSeek has no structured-output schema — spell out the JSON format in the prompt
    const jsonSpec = `

Return ONLY a valid JSON array (no markdown, no explanations) with exactly ${batch.length} objects:
[{"index":${batch[0]?.index ?? 1},"inicioSeg":0,"finSeg":4,"descripcion":"scene in ${l}","prompt":"detailed English prompt","personajesReferenciados":["names"],"locacionReferenciada":"location name or empty string"}]`

    const res = await textComplete(tg, {
      prompt: tg.provider === 'deepseek' ? prompt + jsonSpec : prompt,
      maxTokens: 16384,
      geminiJsonSchema: tg.provider === 'gemini' ? responseSchema : undefined,
    })
    if (!res.text.trim()) throw emptyTextError(tg, res, `pause-batch ${b + 1}/${batches}`)

    const parsed = JSON.parse(extractJSON(res.text))
    // Merge timing from shots (authoritative) with Gemini descriptions/prompts
    allImagenes.push(...parsed.map((item: ImagenVisual, i: number) => ({
      ...item,
      linea: batch[i]?.linea ?? undefined,
      inicioSeg: batch[i]?.inicioSeg ?? item.inicioSeg,
      finSeg: batch[i]?.finSeg ?? item.finSeg,
      imagenGenerada: false,
      nombreArchivo: undefined,
    })))
    totalUsage = addUsage(totalUsage, res.usage)
    lastPrompt = allImagenes[allImagenes.length - 1]?.prompt ?? lastPrompt
  }

  return { imagenes: allImagenes, shots, usage: totalUsage }
}

// ── VEO S: per-fragment image + video prompts ───────────────────────────────────────────────

export interface VeoSPromptResult {
  index: number
  imagenPrompt?: string
  videoPrompt?: string
}

export type VeoSPromptCampo = 'imagen' | 'video' | 'ambos'

/** Generate ONE batch (single LLM call, no internal looping) of VEO S fragment prompts, so the
 *  caller can loop batch-by-batch (like the classic pausas pipeline) and show real incremental
 *  progress instead of one big all-or-nothing call. `campo` selects which prompt(s) to produce —
 *  'imagen' and 'video' can be regenerated independently without touching the other field. */
export async function generateVeoSPromptsBatch(
  tg: TextGenCfg,
  batch: (PauseShot & { imagenPrompt?: string })[],
  personajes: Personaje[],
  lang: Language,
  aspectRatio: AspectRatio,
  campo: VeoSPromptCampo,
  estiloPromptSuffix = 'cinematic photorealistic, shot on Sony A7III, 8K ultra detail',
  assetContext = '',
  locaciones: Locacion[] = [],
  lastLocacionIn?: Locacion,
  lastPromptIn?: string,
  contexto?: string
): Promise<{ prompts: VeoSPromptResult[]; usage: TokenUsage; lastLocacion?: Locacion }> {
  const l = langName[lang]
  const isVertical = aspectRatio === '9:16'
  const ratioDesc = isVertical ? 'vertical 9:16 (portrait, mobile)' : 'horizontal 16:9 (YouTube landscape)'
  let lastLocacion = lastLocacionIn

  const fragList = batch.map(frag => {
    const chars = detectCharacters(frag.linea, personajes)
    const detectedLocs = detectLocations(frag.linea, locaciones)
    if (detectedLocs.length) lastLocacion = detectedLocs[0]
    const charBlock = chars.length
      ? `CHARACTERS IN SCENE: ${chars.map(c => `${c.nombre}: ${c.prompt}`).join(' | ')}`
      : ''
    const locBlock = lastLocacion ? `LOCATION: ${lastLocacion.nombre}: ${lastLocacion.prompt}` : ''
    // When this fragment already has an image prompt (e.g. regenerating just the video prompt
    // after its image changed), anchor to it so the video prompt animates what's actually there.
    const imgBlock = frag.imagenPrompt ? `EXISTING IMAGE PROMPT FOR THIS FRAGMENT (the videoPrompt must animate exactly this):\n${frag.imagenPrompt}` : ''
    return `FRAGMENT ${frag.index} [${frag.duracion}s]:
NARRATION: "${frag.linea}"
${charBlock}
${locBlock}
${imgBlock}`
  }).join('\n\n')

  const imagenSpec = `"imagenPrompt" — a still-frame image prompt (English, min 60 words). Silently identify the single KEY concept/phrase in that fragment's own NARRATION — the specific noun or idea it's actually about (e.g. if the narration says "mamíferos con pezuñas y cuernos", the key concept is hoofed, horned mammals) — and make THAT concept the literal, primary subject filling the frame, WITHOUT ever writing out that identification step or any meta-commentary in the prompt text itself (go straight into describing the scene). Do not default to an abstract infographic, a map, or a generic reaction shot unless the narration itself has no concrete subject at all. Then: embed the FULL character description when listed, embed the FULL location description when listed (so environment stays consistent across consecutive fragments in the same place), describe composition/lighting/mood. If a referenced asset has an @tag (shown as @name in ASSET REFERENCES), write that exact @tag right before its description (e.g. "@maria, a woman with...") AND keep the full description — this lets the user copy the tag into their image tool. Always end with "${estiloPromptSuffix}, ${ratioDesc}".`
  const videoSpec = `"videoPrompt" — an English prompt (min 60 words) for an AI video generator (like Veo/Kling/Runway) that animates ONLY what this fragment's own imagenPrompt already depicts — the same subject, pose, and setting, over that fragment's stated duration (shown as [Ns] above). Describe subtle, grounded motion: small character movement (breathing, blinking, a small gesture, hair/cloth movement), environmental motion (wind, light shift, particles, background motion), and camera movement (push, pull, pan, tilt, slow zoom). Do NOT introduce a new action, a new object, a new character, or any plot progression beyond what the image already shows — use the narration only as a mood/pacing reference, never as a source of new visible content. Do NOT include any dialogue, spoken lines, subtitles, or the narration text itself in this prompt. Do not repeat the full character/location description here — focus on simple, grounded motion and camera work. Do NOT write any @tag here (e.g. "@maria") even if one was used in the imagenPrompt — this is a motion instruction for a clip that animates an already-generated image, not a fresh scene description, so there's no identity to (re-)tag.`

  const fields = campo === 'ambos' ? [imagenSpec, videoSpec] : campo === 'imagen' ? [imagenSpec] : [videoSpec]
  const jsonShape = campo === 'ambos'
    ? `{"index":${batch[0]?.index ?? 1},"imagenPrompt":"...","videoPrompt":"..."}`
    : campo === 'imagen'
      ? `{"index":${batch[0]?.index ?? 1},"imagenPrompt":"..."}`
      : `{"index":${batch[0]?.index ?? 1},"videoPrompt":"..."}`

  const prompt = `You are a visual director creating prompts for an AI video pipeline. Each fragment below is one video clip (its own duration shown in seconds) narrated in ${l}.

VISUAL STYLE: ${estiloPromptSuffix}
${contexto ? `CONTEXT (the whole video's setting/era/subject — keep every fragment consistent with THIS, especially anything generic/unnamed like soldiers, crowds, animals, vehicles that isn't a specifically named character/location below): ${contexto}` : ''}
${assetContext}
${continuityAnchor(lastPromptIn)}
${fragList}

${CONTINUITY_DEFAULT_RULE}

${CONTENT_SAFETY_RULE}

For each fragment, produce ${fields.length === 1 ? 'this prompt' : 'these prompts'}:

${fields.map((f, i) => `${i + 1}. ${f}`).join('\n\n')}

VARIETY RULE: not every fragment needs the protagonist on screen — only for CONCRETE factual/statistical/historical exposition, illustrate the FACT itself (infographic, map, close-up of subject) instead of the current setting. Reflective/emotional narration is NOT this case — see CONTINUITY rule above.

LANGUAGE OF ON-SCREEN TEXT: prompts are written in English (for the AI models), but any text that appears INSIDE the image/video — signs, labels, packaging, posters, infographic captions, subtitles, UI text — MUST be written out verbatim in ${l}, never in English, since the audience speaks ${l}. When a prompt calls for a sign/label/graphic with text, spell out the actual ${l} words to render, don't leave the wording in English or unspecified.

${NO_INVENTED_TEXT_RULE}

REMINDER — OUTPUT LANGUAGE: the narration above is in ${l}, but every "imagenPrompt"/"videoPrompt" value you write must be in ENGLISH regardless — do not slip into ${l} for these fields just because the narration you're reading is long or heavily in ${l}. Only the on-screen-text exception above stays in ${l}.

Return ONLY a valid JSON array with exactly ${batch.length} objects (no markdown, no extra text):
[${jsonShape}]`

  const res = await textComplete(tg, {
    prompt,
    maxTokens: 16384,
    system: 'Return ONLY valid JSON array. No markdown fences. No explanation.',
  })
  if (!res.text.trim()) throw emptyTextError(tg, res, `veoS-prompts-${campo}`)

  const parsed = JSON.parse(extractJSON(res.text))
  const prompts: VeoSPromptResult[] = parsed.map((item: VeoSPromptResult, i: number) => ({
    index: batch[i]?.index ?? item.index,
    ...(campo !== 'video' ? { imagenPrompt: item.imagenPrompt } : {}),
    ...(campo !== 'imagen' ? { videoPrompt: item.videoPrompt } : {}),
  }))

  return { prompts, usage: res.usage, lastLocacion }
}

const VIDEO_TARGET_SEC = 4
const VIDEO_MARGIN_SEC = 2

/** Group consecutive shots (already cut at natural pause boundaries) into ~4s (±2s) windows for video prompts. Never splits a shot. */
function groupShotsForVideo(imagenes: ImagenVisual[]): ImagenVisual[][] {
  const maxSec = VIDEO_TARGET_SEC + VIDEO_MARGIN_SEC
  const groups: ImagenVisual[][] = []
  let current: ImagenVisual[] = []
  let groupStart = 0
  for (const img of imagenes) {
    if (current.length === 0) { current = [img]; groupStart = img.inicioSeg; continue }
    const span = img.finSeg - groupStart
    if (span <= maxSec) current.push(img)
    else { groups.push(current); current = [img]; groupStart = img.inicioSeg }
  }
  if (current.length) groups.push(current)
  return groups
}

/** Real narration text covered by a group: exact `linea` if available (pausas mode), else cross-reference real transcript timestamps by time overlap (fijo mode), else fall back to the generic scene description. */
function narrationForGroup(group: ImagenVisual[], transcriptSegments?: TranscriptSegment[]): string {
  const lineas = group.map(g => g.linea).filter((l): l is string => !!l)
  if (lineas.length === group.length) return lineas.join(' ')

  if (transcriptSegments?.length) {
    const start = group[0].inicioSeg
    const end = group[group.length - 1].finSeg
    const overlapping = transcriptSegments.filter(s => s.start < end && s.end > start)
    if (overlapping.length) return overlapping.map(s => s.text).join(' ')
  }

  return group.map(g => g.descripcion).join(' ')
}

/**
 * Build one video-motion prompt per ~4s group of shots, sourced from the real narration
 * (not the static image prompt), carrying the character's physical/narrative state forward
 * between shots so e.g. someone floating in zero-g doesn't suddenly start walking.
 */
export async function generateVideoPromptsFromShots(
  tg: TextGenCfg,
  imagenes: ImagenVisual[],
  transcriptSegments: TranscriptSegment[] | undefined,
  aspectRatio: AspectRatio,
  estiloPromptSuffix = 'cinematic photorealistic, shot on Sony A7III, 8K ultra detail'
): Promise<{ videoPrompts: VideoPromptShot[]; usage: TokenUsage }> {
  const ratioDesc = aspectRatio === '16:9' ? 'horizontal 16:9' : 'vertical 9:16'
  const groups = groupShotsForVideo(imagenes)
  const videoPrompts: VideoPromptShot[] = []
  let totalUsage: TokenUsage = { inputTokens: 0, outputTokens: 0 }
  let lastState = ''

  for (const group of groups) {
    const first = group[0]
    const last = group[group.length - 1]
    const narracion = narrationForGroup(group, transcriptSegments)
    const durSec = Math.round((last.finSeg - first.inicioSeg) * 10) / 10

    const continuityLine = lastState
      ? `\nPHYSICAL/NARRATIVE STATE CARRIED FROM THE PREVIOUS SHOT: "${lastState}". Unless the narration below explicitly changes it, the character(s) must remain in this exact physical condition/environment (e.g. if they were floating in zero gravity, they keep floating/drifting — do NOT have them walk or stand unless the narration says so).`
      : ''

    const prompt = `You are a cinematographer describing a single continuous ~${durSec}-second AI-generated video shot. The shot STARTS from this exact image (do not contradict its composition):
${first.prompt}

NARRATION happening verbatim during this shot:
"${narracion}"
${continuityLine}

Write a detailed video motion prompt: describe the character's physical ACTION during these seconds (not just camera movement) consistent with the narration and the carried-over physical state, plus an appropriate camera movement, in English. End with "${estiloPromptSuffix}, ${ratioDesc}".

${CONTENT_SAFETY_RULE}

Return ONLY a valid JSON object (no markdown): {"prompt": "the full video motion prompt", "estadoResultante": "one short phrase describing the character's physical state/position at the END of this shot, to carry into the next one (e.g. 'still floating in zero gravity', 'now standing on solid ground')"}`

    const res = await textComplete(tg, {
      prompt,
      maxTokens: 2048,
      system: 'Return ONLY a valid JSON object. No markdown fences. No explanation.',
    })
    totalUsage = addUsage(totalUsage, res.usage)
    if (!res.text.trim()) throw emptyTextError(tg, res, `video-prompt group ${videoPrompts.length + 1}`)

    let parsed: { prompt: string; estadoResultante?: string }
    try {
      parsed = JSON.parse(extractJSON(res.text))
    } catch {
      parsed = { prompt: res.text.trim() }
    }

    videoPrompts.push({ prompt: parsed.prompt, inicioSeg: first.inicioSeg, finSeg: last.finSeg })
    lastState = parsed.estadoResultante || lastState
  }

  return { videoPrompts, usage: totalUsage }
}

const GEMINI_NATIVE_IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-2.5-flash-preview-05-20',
  'gemini-3.1-flash-image',
]

function isGeminiNativeModel(model: string): boolean {
  return GEMINI_NATIVE_IMAGE_MODELS.some(m => model.includes(m) || model === m)
}

export async function generateImage(
  apiKey: string,
  imagenModel: string,
  prompt: string,
  aspectRatio: AspectRatio,
  referenceImages: { data: string; mimeType: string; name?: string; role?: 'personaje' | 'estilo' }[] = []
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey })

  if (isGeminiNativeModel(imagenModel)) {
    const ratio = aspectRatio === '16:9' ? '16:9' : '9:16'
    // Feed character reference images (if any) so the model keeps them consistent
    const reqParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = []
    const charRefs = referenceImages.filter(r => r.role !== 'estilo')
    const styleRef = referenceImages.find(r => r.role === 'estilo')
    for (const ref of charRefs) {
      // Label each reference so the model doesn't blend/drop characters when there are 2+
      reqParts.push({ text: `Reference image for ${ref.name ?? 'a character'}:` })
      reqParts.push({ inlineData: { mimeType: ref.mimeType, data: ref.data } })
    }
    if (styleRef) {
      reqParts.push({ text: 'Reference image for VISUAL STYLE ONLY (ignore its subject/characters/scene — match only its art style, rendering technique, line work, color palette and shading):' })
      reqParts.push({ inlineData: { mimeType: styleRef.mimeType, data: styleRef.data } })
    }
    const multiCharNote = charRefs.length > 1
      ? ` There are ${charRefs.length} distinct characters referenced above — ALL of them must appear together in the final image, each keeping their own reference's exact appearance. Do not merge them into one person or omit any of them.`
      : ''
    const styleNote = styleRef
      ? ` Additionally, one reference image above is labeled VISUAL STYLE ONLY — match its rendering style/technique exactly (same art style as the rest of this video's shots), but do NOT copy its subject, characters, or composition.`
      : ''
    const promptWithRefs = referenceImages.length
      ? `${prompt}\n\nIMPORTANT: Each character-labeled reference image above defines the exact appearance (face, hair, body, clothing style) of the character named right before it. Keep each character visually identical to their own reference across the shot.${multiCharNote}${styleNote}`
      : prompt
    reqParts.push({ text: promptWithRefs })
    const response = await ai.models.generateContent({
      model: imagenModel,
      contents: referenceImages.length ? reqParts : prompt,
      config: {
        responseModalities: ['IMAGE', 'TEXT'],
        imageConfig: { aspectRatio: ratio },
      },
    })

    const parts = response.candidates?.[0]?.content?.parts ?? []
    for (const part of parts) {
      if (part.inlineData?.mimeType?.startsWith('image/')) {
        return part.inlineData.data ?? ''
      }
    }
    throw new Error('No image data returned from Gemini model')
  }

  // Imagen models via generateImages
  const ratio = aspectRatio === '16:9' ? '16:9' : '9:16'
  const response = await ai.models.generateImages({
    model: imagenModel,
    prompt,
    config: {
      numberOfImages: 1,
      aspectRatio: ratio,
      outputMimeType: 'image/png',
    },
  })

  const image = response.generatedImages?.[0]
  if (!image?.image?.imageBytes) throw new Error('No image data returned')
  return image.image.imageBytes
}

/** Rewrite a personaje's visual prompt to match a chosen art style (e.g. stickman, anime), keeping the same physical identity/traits — just reframed in that style's aesthetic. */
export async function regeneratePersonajePrompt(
  tg: TextGenCfg,
  personaje: Personaje,
  estiloLabel: string,
  estiloPromptSuffix: string
): Promise<{ prompt: string; usage: TokenUsage }> {
  const prompt = `You are a character designer. Rewrite the following character's visual description so it matches the "${estiloLabel}" art style below, while keeping the SAME person — same identity, personality-driven traits, age, distinguishing features, and outfit concept. Only the rendering style changes, not who the character is.

CURRENT CHARACTER DESCRIPTION:
${personaje.prompt}

TARGET ART STYLE (embed this exact style language into the new description):
${estiloPromptSuffix}

CRITICAL — this description is used ONLY to generate an isolated character reference portrait (white studio background, no scene), never a story shot. So from the target art style, embed ONLY what changes how the character's own body/materials/linework are rendered: rendering technique (photoreal/2D/3D/painterly/etc), line work, texture, and color-treatment applied to skin, hair, and clothing. NEVER embed anything about background/environment/void color, lighting mood or spotlighting, floating text or typography overlays, film grain/noise, or chromatic fringing/glow effects — those describe the STORY's scenes, not the character portrait itself, and must be left out entirely even if the target art style text mentions them.

Return ONLY a valid JSON object (no markdown): {"prompt": "MINIMUM 100 words. New character prompt fully adapted to the target style, still covering age/build, face, hair, outfit, posture, and distinctive traits — written for AI image generation."}`

  const res = await textComplete(tg, {
    prompt,
    maxTokens: 2048,
    system: 'Return ONLY a valid JSON object. No markdown fences. No explanation.',
  })
  if (!res.text.trim()) throw emptyTextError(tg, res, 'regenerar personaje')
  const parsed = JSON.parse(extractJSON(res.text))
  return { prompt: parsed.prompt, usage: res.usage }
}

export type PersonajeTags = { edad?: string; genero?: string; etnia?: string; nivelEconomico?: string; rol?: string; estiloArte?: string }

/** Auto-tags a batch of character prompts (age/gender/ethnicity/economic-status) for the bulk
 *  "Importar personajes" flow (see /api/assets/import-personajes) — done in batches of ~25 rather
 *  than one call per character so importing 200 of them doesn't mean 200 round trips. Matched
 *  back to the input by array position, not by name (names could repeat/be ambiguous), so the
 *  caller must keep the same order it sent. */
export async function classifyPersonajesTags(
  tg: TextGenCfg,
  personajes: { nombre: string; prompt: string }[]
): Promise<{ tags: PersonajeTags[]; usage: TokenUsage }> {
  const listado = personajes.map((p, i) => `${i}. ${p.nombre}: ${p.prompt}`).join('\n\n')
  const prompt = `For EACH character description below, classify it into exactly these six categories based on what the description itself says (age wording, cultural/ethnic cues in the name and described features, clothing/accessories signaling wealth or lack of it, how the description's tone/features read, and any explicit art-style/rendering wording):

- edad: one of "niño" (child, roughly 4-12), "joven" (teen/young adult, roughly 13-25), "adulto" (roughly 26-59), "anciano" (60+)
- genero: one of "hombre", "mujer"
- etnia: a short lowercase label, e.g. "latino", "coreano", "afrodescendiente", "caucásico", "árabe", "sudasiático", "chino", "japonés" — pick the single best-fitting label, invent a reasonable one if none of these fit
- nivelEconomico: one of "pobre", "medio", "rico" — based on clothing/accessories/styling described
- rol: one of "protagonista" (description reads as good-looking/charismatic/warm/hero-coded), "antagonista" (description reads as sinister/menacing/cold/villain-coded — sharp/cruel features, cold stare, predatory posture, dark severe styling), or "neutral" (neither strongly implied)
- estiloArte: one of "realista" (photorealistic — the default if nothing else is mentioned), "anime", "cartoon" (2D flat/cel-shaded illustrated look), "3d" (3D-rendered/CGI look) — based on any explicit rendering-style wording in the description; default to "realista" when the description doesn't say otherwise

CHARACTERS (index. name: description):
${listado}

Return ONLY a valid JSON object (no markdown): {"tags": [{"index": 0, "edad": "...", "genero": "...", "etnia": "...", "nivelEconomico": "...", "rol": "...", "estiloArte": "..."}, ...]} — one entry per character above, in any order, matched back by "index".`

  const res = await textComplete(tg, {
    prompt,
    maxTokens: Math.max(4096, personajes.length * 200),
    system: 'Return ONLY a valid JSON object. No markdown fences. No explanation.',
  })
  if (!res.text.trim()) throw emptyTextError(tg, res, 'clasificar personajes')
  const parsed = JSON.parse(extractJSON(res.text))
  const byIndex = new Map<number, PersonajeTags>((parsed.tags ?? []).map((t: PersonajeTags & { index: number }) => [t.index, t]))
  const tags = personajes.map((_, i) => byIndex.get(i) ?? {})
  return { tags, usage: res.usage }
}

/** Once the personaje library gets large, embedding every single one's full ~100-word prompt
 *  into every script-generation call (buildLibraryReuseBlock) gets expensive and noisy. This
 *  does a cheap first pass: given only the compact name+tags catalog (buildAssetCatalog, NOT the
 *  full prompts) and a short hint about the story being written, asks which catalog entries are
 *  plausibly worth considering — the caller then builds buildLibraryReuseBlock from just that
 *  shortlist. Never a hard filter: if in doubt this should lean toward including an entry, since
 *  the real fit-or-invent decision still happens in the main generation call afterward. */
export async function pickRelevantAssets(
  tg: TextGenCfg,
  storyHint: string,
  catalog: string
): Promise<{ nombres: string[]; usage: TokenUsage }> {
  const prompt = `A video story is being written. Here's a short hint of what it's about:
"${storyHint.slice(0, 1500)}"

Here is a catalog of available reusable characters (name [age, gender, ethnicity, economic status]):
${catalog}

Which of these characters are plausibly relevant to this story (by role, age, gender, ethnicity or economic status they'd fit)? Be generous/inclusive when in doubt — this is just a first pass, not a final decision. If genuinely none fit, return an empty list.

Return ONLY a valid JSON object (no markdown): {"nombres": ["exact name from the catalog", ...]}`

  const res = await textComplete(tg, { prompt, maxTokens: 4096, system: 'Return ONLY a valid JSON object. No markdown fences. No explanation.' })
  if (!res.text.trim()) return { nombres: [], usage: res.usage }
  try {
    const parsed = JSON.parse(extractJSON(res.text))
    return { nombres: Array.isArray(parsed.nombres) ? parsed.nombres : [], usage: res.usage }
  } catch {
    return { nombres: [], usage: res.usage }
  }
}

/** "Steal" a visual style from a reference image: describe its art technique/aesthetic as a
 * reusable image-gen style prompt — NOT the specific subject/content of the image. */
export async function analyzeStyleFromImage(
  apiKey: string,
  model: string,
  imageBase64: string,
  mimeType: string
): Promise<{ label: string; promptSuffix: string }> {
  const ai = new GoogleGenAI({ apiKey })
  const instruction = `Analyze the ART STYLE of this reference image — NOT what's depicted in it (ignore the specific subject, characters, or scene). I need to reuse this exact visual style/technique to generate completely different scenes later.

Describe, in detail: rendering technique (illustration/photoreal/3D/etc), line work, color palette and grading, lighting approach, shading technique, level of detail, texture, composition style, and any other distinctive visual signature that makes this style recognizable.

Return ONLY a valid JSON object (no markdown): {"label": "short 2-4 word style name", "promptSuffix": "MINIMUM 60 words. Detailed, reusable image-generation style prompt describing ONLY the technique/aesthetic — written so it can be appended to any future prompt to force that same visual style, regardless of subject."}`

  const response = await ai.models.generateContent({
    model,
    contents: [
      { inlineData: { mimeType, data: imageBase64 } },
      { text: instruction },
    ],
    config: { systemInstruction: 'Return ONLY a valid JSON object. No markdown fences. No explanation.' },
  })
  const text = response.text ?? ''
  if (!text.trim()) throw new Error('Gemini no devolvió análisis de estilo')
  return JSON.parse(extractJSON(text))
}

/** Generate a reference image for an Asset (personaje/objeto/locacion): square, isolated on a pure white background. */
/** Generate a small cover/preview image showcasing a visual style, so the user can recognize
 * it at a glance in the style picker — a generic evocative scene, not an isolated white-bg asset. */
export async function generateStyleCover(
  apiKey: string,
  imagenModel: string,
  estiloPromptSuffix: string,
  coverPrompt?: string
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey })
  const subject = coverPrompt?.trim() || 'A cinematic scene of a person standing in a dramatic, evocative environment, mid-action pose, expressive composition.'
  const fullPrompt = `${subject} ${estiloPromptSuffix}`

  if (isGeminiNativeModel(imagenModel)) {
    const response = await ai.models.generateContent({
      model: imagenModel,
      contents: fullPrompt,
      config: { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio: '1:1' } },
    })
    const parts = response.candidates?.[0]?.content?.parts ?? []
    for (const part of parts) {
      if (part.inlineData?.mimeType?.startsWith('image/')) return part.inlineData.data ?? ''
    }
    throw new Error('No image data returned from Gemini model')
  }

  const response = await ai.models.generateImages({
    model: imagenModel,
    prompt: fullPrompt,
    config: { numberOfImages: 1, aspectRatio: '1:1', outputMimeType: 'image/png' },
  })
  const image = response.generatedImages?.[0]
  if (!image?.image?.imageBytes) throw new Error('No image data returned')
  return image.image.imageBytes
}

// The stored personaje.prompt is what the user actually copies out of the app (to paste into an
// external tool like Veo Studio/Nana Banana instead of Framely's own generator) — so the TEXT
// itself must literally state the reference-sheet split, not just imply it and hope an external
// model infers it. Appended in code, not left to the writing model, for the same reason
// stripMarkdownSymbols is: a prompt-only instruction is a request, the model may just drop it.
const DIPTYCH_INSTRUCTION = `Generate this as a SINGLE image split vertically into TWO panels by a thin black line, both panels on a seamless pure white studio background, same character/outfit in both: LEFT PANEL — an intimate close-up headshot from the chest up, facing the camera. RIGHT PANEL — a full-body shot from head to toe, feet and shoes fully visible, standing neutral straight-on, facing the camera, arms relaxed at sides. Soft, even, high-key studio lighting, zero harsh shadows in both panels.`

export function withDiptychInstruction(prompt: string): string {
  return `${(prompt ?? '').trim()}\n\n${DIPTYCH_INSTRUCTION}`
}

const studioConstraint = `CRITICAL — THIS IS A STUDIO PORTRAIT, NOT A SCENE PHOTO: solid pure white background (#FFFFFF) ONLY, completely blank and empty — no window, no rain, no city, no lights, no furniture, no reflections, no room, no environment of any kind, no props, no other people, no black or colored void, no spotlight or dramatic chiaroscuro lighting, no floating text or typography overlays, no film grain/noise, no chromatic fringing or neon glow effects. If the character description below mentions ANY of those (a window, rain, a location, a black background, mood lighting, on-image text, grain, glow) — even as part of describing the character's own "style" — render NONE of it: a flat, evenly lit white studio backdrop is the only background allowed, full stop. Only apply the description's rendering technique (material/texture/line-work/color-treatment) to the character's own body, hair and clothing — never to the background or as a scene effect.`

function buildSingleShotPrompt(prompt: string, shotDesc: string, referenceImage?: { data: string; mimeType: string }): string {
  return referenceImage
    ? `${studioConstraint}

Reference image attached above — a real photo/drawing of this character. Its VISUAL STYLE WINS over anything else: copy its exact art technique (photoreal / flat 2D cartoon / anime / painterly / 3D render / whatever it actually is), line work, shading, coloring approach, and proportions. If the text description below mentions a different art style or technique, IGNORE that part of the text — the reference image's own rendering style is authoritative, never the text's.

Also copy from the reference: face/features, hair, skin/coloring.

TEXT DESCRIPTION (use ONLY for details not visible in the reference — e.g. clothing not shown, personality traits, skin/hair/eye color — NEVER for art style/technique, and NEVER for any scene/environment/lighting-mood detail, that always comes from the reference image or gets discarded per the constraint above. It may also end with an instruction to generate a two-panel/diptych/split image — IGNORE that instruction completely, this call always renders exactly ONE single shot, never two panels):
${prompt}

Render ONE single photo of this exact character, in the SAME art style as the reference image: ${shotDesc}. Pure white background (#FFFFFF), fully isolated subject, nothing else in frame. Even soft lighting appropriate to that art style, no shadows on the background. No props, no other people, no environment.`
    : `${studioConstraint}

Character appearance description (use ONLY for face, hair, body type, skin tone and clothing — IGNORE any scene, action, pose, prop, other person, location or lighting-mood mentioned in it — those describe how the character looks in the STORY, not this portrait. It may also end with an instruction to generate a two-panel/diptych/split image — IGNORE that instruction completely, this call always renders exactly ONE single shot, never two panels):
${prompt}

Render ONE single studio portrait photo of this exact character: ${shotDesc}. Pure white background (#FFFFFF), fully isolated subject, nothing else in frame — if you find yourself rendering a window, rain, a room, or any background object, STOP and replace it with plain white. Even soft studio lighting, no shadows on the background. No props, no other people, no environment, no scene action of any kind.`
}

async function generateSingleShot(ai: GoogleGenAI, imagenModel: string, fullPrompt: string, referenceImage?: { data: string; mimeType: string }): Promise<string> {
  if (isGeminiNativeModel(imagenModel)) {
    const parts: object[] = []
    if (referenceImage) parts.push({ inlineData: { mimeType: referenceImage.mimeType, data: referenceImage.data } })
    parts.push({ text: fullPrompt })
    const response = await ai.models.generateContent({
      model: imagenModel,
      contents: referenceImage ? parts : fullPrompt,
      config: { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio: '3:4' } },
    })
    const resParts = response.candidates?.[0]?.content?.parts ?? []
    for (const part of resParts) {
      if (part.inlineData?.mimeType?.startsWith('image/')) return part.inlineData.data ?? ''
    }
    throw new Error('No image data returned from Gemini model')
  }
  const response = await ai.models.generateImages({
    model: imagenModel,
    prompt: fullPrompt,
    config: { numberOfImages: 1, aspectRatio: '3:4', outputMimeType: 'image/png' },
  })
  const image = response.generatedImages?.[0]
  if (!image?.image?.imageBytes) throw new Error('No image data returned')
  return image.image.imageBytes
}

/** Character reference sheet: a close-up headshot (left) + a full-body shot head-to-toe with
 *  shoes visible (right), white background, side by side. Asking the model for BOTH views
 *  composited in ONE image — tried it again with a very explicit "studio showcase diptych /
 *  LEFT PANEL / RIGHT PANEL" prompt — and it's still unreliable: the model often returns a
 *  single un-split portrait, and since that's still valid image bytes there's no way to detect
 *  the miss and retry from code. So this always generates TWO separate, simple single-subject
 *  images (a far more reliable single-constraint ask for an image model) and composites them
 *  side by side with ffmpeg in code — the split is then 100% guaranteed regardless of how well
 *  the model follows layout instructions. */
export async function generateAssetImage(
  apiKey: string,
  imagenModel: string,
  prompt: string,
  referenceImage?: { data: string; mimeType: string }
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey })
  const closeupPrompt = buildSingleShotPrompt(prompt, 'a close-up headshot/portrait from the chest up, facing the camera', referenceImage)
  const fullBodyPrompt = buildSingleShotPrompt(prompt, 'a full-body shot from head to toe, feet and shoes fully visible (NOT cropped at the knee or thigh), standing neutral straight-on, facing the camera, arms relaxed at sides', referenceImage)

  const [leftB64, rightB64] = await Promise.all([
    generateSingleShot(ai, imagenModel, closeupPrompt, referenceImage),
    generateSingleShot(ai, imagenModel, fullBodyPrompt, referenceImage),
  ])

  const tmpDir = path.join(os.tmpdir(), `asset-sheet-${randomUUID()}`)
  fs.mkdirSync(tmpDir, { recursive: true })
  try {
    const leftPath = path.join(tmpDir, 'left.png')
    const rightPath = path.join(tmpDir, 'right.png')
    const outPath = path.join(tmpDir, 'sheet.png')
    fs.writeFileSync(leftPath, Buffer.from(leftB64, 'base64'))
    fs.writeFileSync(rightPath, Buffer.from(rightB64, 'base64'))
    await compositeSideBySide(leftPath, rightPath, outPath)
    return fs.readFileSync(outPath).toString('base64')
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}
