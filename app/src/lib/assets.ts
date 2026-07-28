export type AssetTipo = 'personaje' | 'objeto' | 'locacion'

export type AssetEdad = 'niño' | 'joven' | 'adulto' | 'anciano'
export type AssetGenero = 'hombre' | 'mujer'
export type AssetNivelEconomico = 'pobre' | 'medio' | 'rico'
export type AssetRol = 'protagonista' | 'antagonista' | 'neutral'
export type AssetEstiloArte = 'realista' | 'anime' | 'cartoon' | '3d'

export interface Asset {
  id: string
  nombre: string          // used as @mention slug (no spaces, lowercase)
  alias: string           // display name
  tipo: AssetTipo
  prompt: string          // visual description / image gen prompt
  imagenFile?: string     // reference image filename (stored in assets/, copied into app storage)
  // Absolute path to an image that stays wherever the user has it on disk — set by "Vincular
  // carpeta de imágenes" in Mis Personajes (matches filename-without-extension to this asset's
  // alias) instead of copying the file into assets/. Mutually exclusive with imagenFile in
  // practice (imagenFile wins if somehow both are set — see the image-serving route/UI).
  imagenFileExterno?: string
  creadoEn: string
  actualizadoEn: string
  // Tags below only apply to tipo 'personaje' — auto-assigned by AI on bulk import
  // (see /api/assets/import-personajes) or left blank for assets created the normal way.
  // Used for (a) filtering/search in Mis Personajes once the library gets large, and
  // (b) narrowing a big library down to a short list before embedding full prompts into a
  // script-generation call — see buildAssetCatalog + pickRelevantAssets in gemini.ts.
  edad?: AssetEdad
  genero?: AssetGenero
  etnia?: string
  nivelEconomico?: AssetNivelEconomico
  // "protagonista" = written/described as good-looking, charismatic, hero-coded; "antagonista" =
  // written/described as sinister/menacing, villain-coded; "neutral" = neither read strongly.
  rol?: AssetRol
  // Rendering technique the prompt itself calls for — defaults to "realista" for prompts that
  // don't say otherwise (photoreal is this app's default look), lets banks in other art styles
  // (anime characters, cartoon, 3D-rendered) be told apart and filtered.
  estiloArte?: AssetEstiloArte
}

export const TIPO_LABEL: Record<AssetTipo, string> = {
  personaje: 'Personaje',
  objeto: 'Objeto',
  locacion: 'Locación',
}

export const TIPO_EMOJI: Record<AssetTipo, string> = {
  personaje: '🧑',
  objeto: '📦',
  locacion: '📍',
}

/** Parses the bulk-import text format used by "Importar personajes" in Mis Personajes: blocks
 *  separated by a blank line, each block is ONE line/paragraph starting with "Name. " (the
 *  character's name, a period, a space, then the prompt starting lowercase — e.g. "Amina. a
 *  19-year-old..."), never "Name.\n\nName is a 19-year-old..." on its own line. Blocks that don't
 *  match that shape (no "name. " prefix, or an implausibly long "name") are skipped rather than
 *  imported wrong — better to silently drop a malformed block than create a garbage asset. */
export function parsePersonajesBloque(text: string): { nombre: string; prompt: string }[] {
  const blocks = text.split(/\n\s*\n+/).map(b => b.trim().replace(/\s+/g, ' ')).filter(Boolean)
  const out: { nombre: string; prompt: string }[] = []
  for (const block of blocks) {
    const idx = block.indexOf('. ')
    if (idx === -1) continue
    const nombre = block.slice(0, idx).trim()
    const prompt = block.slice(idx + 2).trim()
    if (!nombre || !prompt || nombre.length > 60) continue
    out.push({ nombre, prompt })
  }
  return out
}

/** Lowercase + strip accents/diacritics + trim — used to match a filename like "Andres.png"
 *  (no accent, however the user happened to save it) against an asset's alias "Andrés". */
export function normalizeNombre(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Extract @mentions from any text */
export function extractMentions(text: string): string[] {
  const matches = text.match(/@([\w\-áéíóúüñÁÉÍÓÚÜÑ]+)/g) ?? []
  return [...new Set(matches.map(m => m.slice(1).toLowerCase()))]
}

/** Resolve @mentions to matching assets */
export function resolveMentions(text: string, assets: Asset[]): Asset[] {
  const mentions = extractMentions(text)
  return assets.filter(a => mentions.includes(a.nombre.toLowerCase()))
}

/** Build injection block for AI prompts */
export function buildAssetContext(assets: Asset[]): string {
  if (!assets.length) return ''
  const lines = assets.map(a =>
    `• @${a.nombre} (${TIPO_LABEL[a.tipo]}): ${a.prompt}`
  )
  return `\nASSET REFERENCES (use these descriptions whenever the asset appears):\n${lines.join('\n')}`
}

/** Matches project-local personaje/locación/prop entries (by their "nombre" field) against the
 *  user's saved library assets of the same tipo — comparing against either the asset's alias
 *  (display name) or its @slug, case-insensitively. Used to bring @tag image-prompt referencing
 *  back for assets the script-writer reused, without requiring the user to manually type
 *  @mentions anywhere (see buildLibraryReuseBlock, used only when the user opted in at project
 *  creation to "mantener los mismos personajes"). */
export function matchAssetsByName(items: { nombre: string }[], assets: Asset[], tipo: AssetTipo): Asset[] {
  const names = new Set(items.map(i => i.nombre.trim().toLowerCase()).filter(Boolean))
  if (!names.size) return []
  return assets.filter(a => a.tipo === tipo && (names.has(a.alias.trim().toLowerCase()) || names.has(a.nombre.trim().toLowerCase())))
}

/** Formats the user's FULL asset library (not just what's @-mentioned somewhere) as an
 *  instruction telling the script-writing AI to reuse a matching entry verbatim instead of
 *  inventing a new character/location/prop — this is what makes "mantener los mismos
 *  personajes" work without the user having to manually @-mention every one of them. */
export function buildLibraryReuseBlock(assets: Asset[]): string {
  if (!assets.length) return ''
  const tagLine = (a: Asset) => [a.edad, a.genero, a.etnia, a.nivelEconomico, a.rol !== 'neutral' ? a.rol : undefined, a.estiloArte].filter(Boolean).join(', ')
  const section = (tipo: AssetTipo) => {
    const items = assets.filter(a => a.tipo === tipo)
    if (!items.length) return ''
    return `${TIPO_LABEL[tipo]}s:\n${items.map(a => {
      const tags = tipo === 'personaje' ? tagLine(a) : ''
      return `- ${a.alias}${tags ? ` [${tags}]` : ''}: ${a.prompt}`
    }).join('\n')}`
  }
  const blocks = (['personaje', 'locacion', 'objeto'] as AssetTipo[]).map(section).filter(Boolean)
  if (!blocks.length) return ''
  return `\n\nEXISTING ASSET LIBRARY — the user wants to REUSE these across projects whenever they fit the story, instead of inventing new ones every time. If your story naturally needs a character/location/prop matching one of these (by role, type, or the bracketed tags — age/gender/ethnicity/economic status), use the name and description below EXACTLY (do not paraphrase the name) for that entry in your output. Only invent brand-new characters/locations/props for things that don't match anything here.\n\n${blocks.join('\n\n')}`
}

/** Compact "name + tags only" listing (NO full prompt text) — used to let an AI call pick which
 *  library characters fit a story BEFORE paying the token cost of embedding all of their full
 *  ~100-word prompts. Only meaningful once the personaje library is large (see pickRelevantAssets
 *  in gemini.ts, which is only invoked past a size threshold — small libraries just embed
 *  everything directly via buildLibraryReuseBlock, no pre-filtering needed). */
export function buildAssetCatalog(assets: Asset[]): string {
  const personajes = assets.filter(a => a.tipo === 'personaje')
  if (!personajes.length) return ''
  return personajes.map(a => {
    const tags = [a.edad, a.genero, a.etnia, a.nivelEconomico, a.rol !== 'neutral' ? a.rol : undefined, a.estiloArte].filter(Boolean).join(', ')
    return `- ${a.alias}${tags ? ` [${tags}]` : ''}`
  }).join('\n')
}
