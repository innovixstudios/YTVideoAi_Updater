import path from 'path'
import fs from 'fs'
import { Proyecto, Config, Paso1Data, Lote } from '@/types'
import { encryptSecret, decryptSecret } from './crypto'

const API_KEY_FIELDS = ['geminiApiKey', 'elevenLabsApiKey', 'huggingFaceApiKey', 'deepseekApiKey'] as const

// FRAMELY_DATA_DIR is set by Electron's main.js ONLY for packaged builds, pointing at
// app.getPath('userData') — outside the install directory. This matters because the install
// directory gets wiped and replaced by the installer on every update: DATA_DIR used to always
// be process.cwd() (the standalone server's cwd, which in production IS the install dir), so
// every update silently destroyed real user projects. Falls back to a local ./data folder for
// `next dev` / running the standalone server outside Electron, where that risk doesn't apply.
//
// turbopackIgnore: this is a fixed, static path — the dynamic userId only ever appears in
// getUserDir() below. Without the ignore comment, Next's file tracer treats any dynamic
// path built from DATA_DIR as "might read anything under data/", and copies the ENTIRE
// (potentially multi-GB, full of real project data) data/ folder into the standalone
// production build — which is what happened and bloated the installer to 4GB+.
const DATA_DIR = process.env.FRAMELY_DATA_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), 'data')

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

// ── Local TTS (sherpa-onnx VITS voices / Kokoro) ────────────────────────────
// Shared across every account on this machine (not per-userId) — these are machine
// resources (downloaded voice models), not per-account data. Lives under DATA_DIR so it's
// already covered by the outputFileTracingExcludes 'data/**' guard.

export function getLocalTtsDir(): string {
  const dir = path.join(DATA_DIR, '_local-tts')
  ensureDir(dir)
  return dir
}

// 'sherpa-voices' (not 'piper-voices') deliberately — this replaced the old Piper binary
// integration (archived project, crashed with STATUS_STACK_BUFFER_OVERRUN on some machines)
// with sherpa-onnx-node, which loads the same Piper-format VITS voices via a native Node
// binding instead of spawning a prebuilt .exe. Old piper-voices/piper-bin folders from a
// previous install are simply orphaned, not migrated — they were never more than a flat
// .onnx+.onnx.json pair with no tokens.txt/espeak-ng-data, incompatible with this format anyway.
export function getSherpaVoicesDir(): string {
  const dir = path.join(getLocalTtsDir(), 'sherpa-voices')
  ensureDir(dir)
  return dir
}

// Offline speech-to-text model (NeMo FastConformer transducer, multilingual incl. es/en) — used
// as the fully-local STT provider. Separate subfolder from TTS voices since it's one shared
// model (not per-voice), downloaded once regardless of which TTS engine/voice is selected.
export function getSherpaSttDir(): string {
  const dir = path.join(getLocalTtsDir(), 'sherpa-stt')
  ensureDir(dir)
  return dir
}

// ── User dirs ────────────────────────────────────────────────────────────────

export function getUserDir(userId: string) {
  return path.join(DATA_DIR, 'users', userId)
}

// Global end-screen image/video (Configuración → Exportación) — one per account, appended
// after every exported video regardless of project mode.
export function getPantallaFinalDir(userId: string): string {
  const dir = path.join(getUserDir(userId), 'pantalla-final')
  ensureDir(dir)
  return dir
}

export function getProjectsDir(userId: string) {
  return path.join(getUserDir(userId), 'projects')
}

export function getProjectDir(userId: string, projectId: string) {
  return path.join(getProjectsDir(userId), projectId)
}

// ── Config ───────────────────────────────────────────────────────────────────

const CONFIG_DEFAULTS: Config = {
  geminiApiKey: '',
  elevenLabsApiKey: '',
  deepseekApiKey: '',
  textProvider: 'gemini',
  geminiImagenModel: 'gemini-2.5-flash-image',
  geminiTextModel: 'gemini-2.5-flash',
  promptGuion: null,
  promptMiniaturas: null,
  promptVideo: null,
  sttProvider: 'gemini',
  ttsProvider: 'elevenlabs',
}

// Desktop build: API keys stay 100% local (AES-encrypted in config.json, never sent to any
// server) — this is the user's own machine, so there's no shared-hosting reason to keep them
// off-box the way the hosted web version does with Supabase.
const ENC_PREFIX = 'enc:'

export async function readConfig(userId: string): Promise<Config> {
  const configFile = path.join(getUserDir(userId), 'config.json')
  let local: Record<string, unknown> = {}
  if (fs.existsSync(configFile)) {
    const raw = fs.readFileSync(configFile, 'utf-8').replace(/^﻿/, '')
    try { local = JSON.parse(raw) } catch { local = {} }
  }

  const decrypted: Partial<Config> = { ...local }
  for (const f of API_KEY_FIELDS) {
    const stored = local[f]
    if (typeof stored === 'string' && stored.startsWith(ENC_PREFIX)) {
      decrypted[f] = decryptSecret(stored.slice(ENC_PREFIX.length))
    }
  }

  return { ...CONFIG_DEFAULTS, ...local, ...decrypted }
}

export async function writeConfig(userId: string, config: Config): Promise<void> {
  const toStore: Record<string, unknown> = { ...config }
  for (const f of API_KEY_FIELDS) {
    const value = (config as Partial<Record<typeof f, string>>)[f]
    toStore[f] = value ? ENC_PREFIX + encryptSecret(value) : ''
  }
  const userDir = getUserDir(userId)
  ensureDir(userDir)
  fs.writeFileSync(path.join(userDir, 'config.json'), JSON.stringify(toStore, null, 2))
}

// ── Projects ─────────────────────────────────────────────────────────────────

export function listProjects(userId: string): Proyecto[] {
  const dir = getProjectsDir(userId)
  if (!fs.existsSync(dir)) return []
  const projects: Proyecto[] = []
  for (const sub of fs.readdirSync(dir)) {
    const file = path.join(dir, sub, 'proyecto.json')
    if (fs.existsSync(file)) {
      try { projects.push(JSON.parse(fs.readFileSync(file, 'utf-8'))) } catch {}
    }
  }
  return projects.sort((a, b) => new Date(b.actualizadoEn).getTime() - new Date(a.actualizadoEn).getTime())
}

export function readProject(userId: string, projectId: string): Proyecto | null {
  const file = path.join(getProjectDir(userId, projectId), 'proyecto.json')
  if (!fs.existsSync(file)) return null
  return JSON.parse(fs.readFileSync(file, 'utf-8'))
}

export function writeProject(userId: string, proyecto: Proyecto): void {
  const dir = getProjectDir(userId, proyecto.id)
  ensureDir(dir)
  ensureDir(path.join(dir, 'paso1', 'miniaturas'))
  ensureDir(path.join(dir, 'paso1', 'personajes'))
  ensureDir(path.join(dir, 'paso2', 'imagenes'))
  ensureDir(path.join(dir, 'paso3'))
  ensureDir(path.join(dir, 'paso4'))
  proyecto.actualizadoEn = new Date().toISOString()
  fs.writeFileSync(path.join(dir, 'proyecto.json'), JSON.stringify(proyecto, null, 2))
}

export function deleteProject(userId: string, projectId: string): void {
  const dir = getProjectDir(userId, projectId)
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })
}

// ── Modo Masivo (lotes) ──────────────────────────────────────────────────────

export function getLotesDir(userId: string): string {
  const dir = path.join(getUserDir(userId), 'lotes')
  ensureDir(dir)
  return dir
}

// Lotes written before videosDir existed have it undefined despite the type now marking it
// required — fall back to the old flat folderPath so an in-progress lote from before this
// change doesn't crash the watcher/controller-send code that now expects videosDir to exist.
function migrateLote(lote: Lote): Lote {
  if (!lote.videosDir) lote.videosDir = lote.folderPath
  return lote
}

export function listLotes(userId: string): Lote[] {
  const dir = getLotesDir(userId)
  const lotes: Lote[] = []
  for (const sub of fs.readdirSync(dir)) {
    if (!sub.endsWith('.json')) continue
    try { lotes.push(migrateLote(JSON.parse(fs.readFileSync(path.join(dir, sub), 'utf-8')))) } catch {}
  }
  return lotes.sort((a, b) => new Date(b.actualizadoEn).getTime() - new Date(a.actualizadoEn).getTime())
}

export function readLote(userId: string, loteId: string): Lote | null {
  const file = path.join(getLotesDir(userId), `${loteId}.json`)
  if (!fs.existsSync(file)) return null
  return migrateLote(JSON.parse(fs.readFileSync(file, 'utf-8')))
}

export function writeLote(userId: string, lote: Lote): void {
  lote.actualizadoEn = new Date().toISOString()
  fs.writeFileSync(path.join(getLotesDir(userId), `${lote.id}.json`), JSON.stringify(lote, null, 2))
}

// Only removes the lote's own record — deleting the projects it created (loteId-matched) is
// the caller's job, since that's a cascading, possibly-large operation the caller may want to
// report progress on.
export function deleteLoteRecord(userId: string, loteId: string): void {
  const file = path.join(getLotesDir(userId), `${loteId}.json`)
  if (fs.existsSync(file)) fs.rmSync(file, { force: true })
}

// ── Images ────────────────────────────────────────────────────────────────────

export function saveImage(userId: string, proyectoId: string, index: number, base64Data: string): string {
  const filename = `img-${String(index).padStart(3, '0')}.png`
  const filepath = path.join(getProjectDir(userId, proyectoId), 'paso2', 'imagenes', filename)
  fs.writeFileSync(filepath, Buffer.from(base64Data, 'base64'))
  return filename
}

export function imageExists(userId: string, proyectoId: string, filename: string): boolean {
  return fs.existsSync(path.join(getProjectDir(userId, proyectoId), 'paso2', 'imagenes', filename))
}

// Save raw image bytes into paso2/imagenes with a unique filename (for user uploads / replacements)
export function saveImageBuffer(userId: string, proyectoId: string, buffer: Buffer, ext = 'png'): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'paso2', 'imagenes')
  ensureDir(dir)
  const filename = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  fs.writeFileSync(path.join(dir, filename), buffer)
  return filename
}

// ── Recursos (user-uploaded media library per project) ─────────────────────────

export function getRecursosDir(userId: string, proyectoId: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'recursos')
  ensureDir(dir)
  return dir
}

function sanitizeName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w.\-]/g, '_').replace(/_+/g, '_')
}

export function saveRecurso(userId: string, proyectoId: string, originalName: string, buffer: Buffer): string {
  const dir = getRecursosDir(userId, proyectoId)
  const safe = sanitizeName(originalName) || 'imagen.png'
  const ext = safe.includes('.') ? safe.split('.').pop()! : 'png'
  const base = safe.replace(/\.[^.]+$/, '')
  let filename = `${base}.${ext}`
  let n = 1
  while (fs.existsSync(path.join(dir, filename))) { filename = `${base}-${n}.${ext}`; n++ }
  fs.writeFileSync(path.join(dir, filename), buffer)
  return filename
}

export function listRecursos(userId: string, proyectoId: string): string[] {
  const dir = path.join(getProjectDir(userId, proyectoId), 'recursos')
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir)
    .filter(f => /\.(png|jpe?g|webp|gif|mp4|webm|mov|m4v)$/i.test(f))
    .sort((a, b) => {
      try {
        return fs.statSync(path.join(dir, b)).mtimeMs - fs.statSync(path.join(dir, a)).mtimeMs
      } catch { return 0 }
    })
}

export function readRecursoBuffer(userId: string, proyectoId: string, filename: string): Buffer | null {
  const fp = path.join(getProjectDir(userId, proyectoId), 'recursos', path.basename(filename))
  if (!fs.existsSync(fp)) return null
  return fs.readFileSync(fp)
}

export function deleteRecurso(userId: string, proyectoId: string, filename: string): void {
  const fp = path.join(getProjectDir(userId, proyectoId), 'recursos', path.basename(filename))
  try { if (fs.existsSync(fp)) fs.unlinkSync(fp) } catch {}
}

export function saveMiniatura(userId: string, proyectoId: string, index: number, base64Data: string, variant?: string): string {
  const filename = `miniatura-${String(index).padStart(2, '0')}${variant ? `-${variant}` : ''}.png`
  const filepath = path.join(getProjectDir(userId, proyectoId), 'paso1', 'miniaturas', filename)
  fs.writeFileSync(filepath, Buffer.from(base64Data, 'base64'))
  return filename
}

export function savePersonajeImage(userId: string, proyectoId: string, index: number, base64Data: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'paso1', 'personajes')
  ensureDir(dir)
  const filename = `personaje-${String(index).padStart(2, '0')}.png`
  fs.writeFileSync(path.join(dir, filename), Buffer.from(base64Data, 'base64'))
  return filename
}

// ── Audio ─────────────────────────────────────────────────────────────────────

export function saveAudio(userId: string, proyectoId: string, buffer: Buffer): string {
  const filepath = path.join(getProjectDir(userId, proyectoId), 'paso3', 'audio.mp3')
  fs.writeFileSync(filepath, buffer)
  return 'audio.mp3'
}

export function audioExists(userId: string, proyectoId: string): boolean {
  return fs.existsSync(path.join(getProjectDir(userId, proyectoId), 'paso3', 'audio.mp3'))
}

// ── Music tracks (background music mix, shared by both classic and VEO S export) ───────────

export function getMusicaDir(userId: string, proyectoId: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'musica')
  ensureDir(dir)
  return dir
}

export function saveMusica(userId: string, proyectoId: string, originalName: string, buffer: Buffer): string {
  const dir = getMusicaDir(userId, proyectoId)
  const safe = sanitizeName(originalName) || 'pista.mp3'
  const ext = safe.includes('.') ? safe.split('.').pop()! : 'mp3'
  const base = safe.replace(/\.[^.]+$/, '')
  let filename = `${base}.${ext}`
  let n = 1
  while (fs.existsSync(path.join(dir, filename))) { filename = `${base}-${n}.${ext}`; n++ }
  fs.writeFileSync(path.join(dir, filename), buffer)
  return filename
}

export function deleteMusica(userId: string, proyectoId: string, filename: string): void {
  const fp = path.join(getMusicaDir(userId, proyectoId), path.basename(filename))
  try { if (fs.existsSync(fp)) fs.unlinkSync(fp) } catch {}
}

// ── VEO S: per-fragment audio + imported video clips ────────────────────────────

export function getVeoSFragmentosDir(userId: string, proyectoId: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'veoS', 'audio')
  ensureDir(dir)
  return dir
}

export function saveVeoSFragmentoAudio(userId: string, proyectoId: string, index: number, buffer: Buffer): string {
  const filename = `audio-${String(index).padStart(3, '0')}.mp3`
  fs.writeFileSync(path.join(getVeoSFragmentosDir(userId, proyectoId), filename), buffer)
  return filename
}

export function getVeoSVideosDir(userId: string, proyectoId: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'veoS', 'videos')
  ensureDir(dir)
  return dir
}

export function saveVeoSFragmentoVideo(userId: string, proyectoId: string, index: number, buffer: Buffer, ext = 'mp4'): string {
  const filename = `video-${String(index).padStart(3, '0')}.${ext}`
  fs.writeFileSync(path.join(getVeoSVideosDir(userId, proyectoId), filename), buffer)
  return filename
}

// Shorts — exported clips built from existing fragments/planos (Shorts step, after the editor).
export function getShortsDir(userId: string, proyectoId: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'shorts')
  ensureDir(dir)
  return dir
}

// Trailer — new narration audio + montage assembled from existing fragments/planos, both live
// alongside the Shorts exports since they're the same kind of "reuse-what's-already-made" output.
export function getTrailerDir(userId: string, proyectoId: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'trailer')
  ensureDir(dir)
  return dir
}

export function saveTrailerAudio(userId: string, proyectoId: string, buffer: Buffer): string {
  fs.writeFileSync(path.join(getTrailerDir(userId, proyectoId), 'narracion.mp3'), buffer)
  return 'narracion.mp3'
}

export function getVeoSImagenesDir(userId: string, proyectoId: string): string {
  const dir = path.join(getProjectDir(userId, proyectoId), 'veoS', 'imagenes')
  ensureDir(dir)
  return dir
}

export function saveVeoSFragmentoImagen(userId: string, proyectoId: string, index: number, base64Data: string): string {
  const filename = `img-${String(index).padStart(3, '0')}.png`
  fs.writeFileSync(path.join(getVeoSImagenesDir(userId, proyectoId), filename), Buffer.from(base64Data, 'base64'))
  return filename
}

// ── Estilos miniaturas ────────────────────────────────────────────────────────

import type { EstiloMiniatura } from './estilos-miniaturas'

export function readEstilosMiniaturas(userId: string): EstiloMiniatura[] {
  const file = path.join(getUserDir(userId), 'estilos-miniaturas.json')
  if (!fs.existsSync(file)) return []
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')) } catch { return [] }
}

export function writeEstilosMiniaturas(userId: string, estilos: EstiloMiniatura[]): void {
  const dir = getUserDir(userId)
  ensureDir(dir)
  fs.writeFileSync(path.join(dir, 'estilos-miniaturas.json'), JSON.stringify(estilos, null, 2))
}

// ── Assets (@mentions) ───────────────────────────────────────────────────────

import type { Asset } from './assets'
import { matchAssetsByName } from './assets'

export function readAssets(userId: string): Asset[] {
  const file = path.join(getUserDir(userId), 'assets.json')
  if (!fs.existsSync(file)) return []
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')) } catch { return [] }
}

export function writeAssets(userId: string, assets: Asset[]): void {
  const dir = getUserDir(userId)
  ensureDir(dir)
  fs.writeFileSync(path.join(dir, 'assets.json'), JSON.stringify(assets, null, 2))
}

export function getAssetsDir(userId: string): string {
  const dir = path.join(getUserDir(userId), 'assets')
  ensureDir(dir)
  return dir
}

/** Replace a personaje (by index, default 0 = protagonist) with an existing "Mis Personajes"
 *  asset — copies its reference image into the project's own paso1/personajes folder (existing
 *  routes read reference images from there, not from the global assets dir), so a reusable
 *  character keeps its exact identity across every project it's picked for. Used both at project
 *  creation and later, when swapping out a character that already exists in a project. */
export function applyPersonajeAsset(
  userId: string,
  proyectoId: string,
  personajes: import('@/types').Personaje[],
  assetId: string,
  targetIndex = 0
): import('@/types').Personaje[] {
  const asset = readAssets(userId).find(a => a.id === assetId && a.tipo === 'personaje')
  if (!asset) return personajes

  // A linked-folder image (imagenFileExterno, see /api/assets/link-images-folder) lives outside
  // app storage by design — DOES get copied here though, same as imagenFile: this copy lands in
  // the PROJECT's own folder (not assets/), so the project stays self-contained and the source
  // image can move/be deleted later without breaking the project that already used it.
  const srcInfo = asset.imagenFile
    ? { srcPath: path.join(getAssetsDir(userId), asset.imagenFile), ext: (asset.imagenFile.split('.').pop() || 'png').toLowerCase() }
    : asset.imagenFileExterno
      ? { srcPath: asset.imagenFileExterno, ext: (asset.imagenFileExterno.split('.').pop() || 'png').toLowerCase() }
      : null

  let imagenFile: string | undefined
  if (srcInfo && fs.existsSync(srcInfo.srcPath)) {
    const dir = path.join(getProjectDir(userId, proyectoId), 'paso1', 'personajes')
    ensureDir(dir)
    imagenFile = `personaje-${String(targetIndex).padStart(2, '0')}.${srcInfo.ext}`
    fs.copyFileSync(srcInfo.srcPath, path.join(dir, imagenFile))
  }

  const fixed: import('@/types').Personaje = { nombre: asset.alias, descripcion: asset.prompt.slice(0, 140), prompt: asset.prompt, imagenFile }
  if (!personajes.length) return [fixed]
  const result = [...personajes]
  result[targetIndex] = fixed
  return result
}

/** Applied when the user opted into "mantener los mismos personajes" at project creation
 *  (Proyecto.usarLibreriaAssets). The script writer was already told (buildLibraryReuseBlock)
 *  to reuse a matching library asset's exact name for anything it decided to reuse — this
 *  finds those name matches in what it actually returned and locks them to the library's
 *  canonical version: personajes get the full applyPersonajeAsset treatment (reference image
 *  included, at whatever index they ended up at), locaciones/props get their prompt text
 *  replaced with the asset's (no reference-image field exists for those yet). Anything the AI
 *  invented fresh (no name match) is left untouched either way. */
export function reconcileLibraryAssets(userId: string, proyectoId: string, paso1: Paso1Data, assetsOverride?: Asset[]): Paso1Data {
  const allAssets = assetsOverride ?? readAssets(userId)

  const matchedPersonajes = matchAssetsByName(paso1.personajes, allAssets, 'personaje')
  let personajes = paso1.personajes
  personajes.forEach((p, i) => {
    const asset = matchedPersonajes.find(a => a.alias.toLowerCase() === p.nombre.toLowerCase() || a.nombre.toLowerCase() === p.nombre.toLowerCase())
    if (asset) personajes = applyPersonajeAsset(userId, proyectoId, personajes, asset.id, i)
  })

  const matchByName = (nombre: string, tipo: 'locacion' | 'objeto') =>
    allAssets.find(a => a.tipo === tipo && (a.alias.toLowerCase() === nombre.toLowerCase() || a.nombre.toLowerCase() === nombre.toLowerCase()))

  const locaciones = paso1.locaciones.map(l => {
    const asset = matchByName(l.nombre, 'locacion')
    return asset ? { ...l, prompt: asset.prompt } : l
  })
  const props = paso1.props.map(pr => {
    const asset = matchByName(pr.nombre, 'objeto')
    return asset ? { ...pr, prompt: asset.prompt } : pr
  })

  return { ...paso1, personajes, locaciones, props }
}

/** After swapping a personaje's name, existing shot/fragment prompts that mentioned the OLD name
 *  won't match it anymore, so the reference-image-attachment logic (which matches by name) never
 *  fires. This does a plain text find/replace of the old name for the new one across every
 *  already-generated prompt, so they start referencing the replacement character without having
 *  to regenerate the prompts from scratch. */
export function renamePersonajeInPrompts(proyecto: import('@/types').Proyecto, oldNombre: string, newNombre: string): number {
  if (!oldNombre.trim() || oldNombre === newNombre) return 0
  const oldBase = oldNombre.split(/[\s(]/)[0]
  const re = new RegExp(oldBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  let count = 0

  if (proyecto.paso2?.imagenesVisuales) {
    for (const img of proyecto.paso2.imagenesVisuales) {
      if (img.prompt && re.test(img.prompt)) { img.prompt = img.prompt.replace(re, newNombre); count++ }
      img.personajesReferenciados = (img.personajesReferenciados ?? []).map(n => re.test(n) ? newNombre : n)
    }
  }
  if (proyecto.veoS?.fragmentos) {
    for (const frag of proyecto.veoS.fragmentos) {
      if (frag.imagenPrompt && re.test(frag.imagenPrompt)) { frag.imagenPrompt = frag.imagenPrompt.replace(re, newNombre); count++ }
      if (frag.videoPrompt && re.test(frag.videoPrompt)) { frag.videoPrompt = frag.videoPrompt.replace(re, newNombre); count++ }
    }
  }
  return count
}

// ── Estilos visuales ─────────────────────────────────────────────────────────

import { ESTILOS_VISUALES_LEGACY_CUSTOM, type EstiloVisual } from './estilos'

export function readEstilosVisuales(userId: string): EstiloVisual[] {
  const dir = getUserDir(userId)
  const file = path.join(dir, 'estilos-visuales.json')
  const migratedFlag = path.join(dir, 'estilos-visuales-legacy-migrated.json')

  let estilos: EstiloVisual[] = []
  if (fs.existsSync(file)) {
    try { estilos = JSON.parse(fs.readFileSync(file, 'utf-8')) } catch { estilos = [] }
  }

  // Migration: styles that used to be builtin (Stickman, Anime, Anime High School) become
  // this user's own custom styles so they keep them, without offering them to other users.
  // Tracks migrated ids individually so a partial run resumes and finishes on the next read.
  let migratedIds: string[] = []
  if (fs.existsSync(migratedFlag)) {
    try { migratedIds = JSON.parse(fs.readFileSync(migratedFlag, 'utf-8')) } catch { migratedIds = [] }
  }
  const pending = ESTILOS_VISUALES_LEGACY_CUSTOM.filter(l => !migratedIds.includes(l.id))
  if (pending.length) {
    const existingIds = new Set(estilos.map(e => e.id))
    for (const legacy of pending) {
      if (!existingIds.has(legacy.id)) estilos.push(legacy)
      migratedIds.push(legacy.id)
    }
    ensureDir(dir)
    fs.writeFileSync(file, JSON.stringify(estilos, null, 2))
    fs.writeFileSync(migratedFlag, JSON.stringify(migratedIds))
  }

  return estilos
}

export function writeEstilosVisuales(userId: string, estilos: EstiloVisual[]): void {
  const dir = getUserDir(userId)
  ensureDir(dir)
  fs.writeFileSync(path.join(dir, 'estilos-visuales.json'), JSON.stringify(estilos, null, 2))
}

// Cover thumbnails for estilo cards — kept separate from the override list so builtin
// styles (with no override) can still have a generated preview.
export function readEstiloCovers(userId: string): Record<string, string> {
  const file = path.join(getUserDir(userId), 'estilos-covers.json')
  if (!fs.existsSync(file)) return {}
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')) } catch { return {} }
}

export function saveEstiloCover(userId: string, estiloId: string, base64Data: string): string {
  const dir = path.join(getUserDir(userId), 'estilos-covers')
  ensureDir(dir)
  const filename = `${estiloId}.png`
  fs.writeFileSync(path.join(dir, filename), Buffer.from(base64Data, 'base64'))
  const covers = readEstiloCovers(userId)
  covers[estiloId] = filename
  fs.writeFileSync(path.join(getUserDir(userId), 'estilos-covers.json'), JSON.stringify(covers, null, 2))
  return filename
}

// ── Prompts narrador ─────────────────────────────────────────────────────────

import { ESTILOS_LEGACY_CUSTOM, type EstiloNarrador } from './prompts-narrador'

export function readPromptsNarrador(userId: string): EstiloNarrador[] {
  const dir = getUserDir(userId)
  const file = path.join(dir, 'prompts-narrador.json')
  const migratedFlag = path.join(dir, 'prompts-narrador-legacy-migrated.json')

  let prompts: EstiloNarrador[] = []
  if (fs.existsSync(file)) {
    try { prompts = JSON.parse(fs.readFileSync(file, 'utf-8')) } catch { prompts = [] }
  }

  // Migration: styles that used to be builtin (traición, comedia, educativo) become this
  // user's own custom styles so they keep them, without offering them to other users.
  // Tracks migrated ids individually (not a single done/not-done flag) so a partial run —
  // e.g. interrupted by a dev-server hot-reload — resumes and finishes on the next read
  // instead of getting silently marked "done" while some ids are still missing.
  let migratedIds: string[] = []
  if (fs.existsSync(migratedFlag)) {
    try { migratedIds = JSON.parse(fs.readFileSync(migratedFlag, 'utf-8')) } catch { migratedIds = [] }
  }
  const pending = ESTILOS_LEGACY_CUSTOM.filter(l => !migratedIds.includes(l.id))
  if (pending.length) {
    const existingIds = new Set(prompts.map(p => p.id))
    for (const legacy of pending) {
      if (!existingIds.has(legacy.id)) prompts.push(legacy)
      migratedIds.push(legacy.id)
    }
    ensureDir(dir)
    fs.writeFileSync(file, JSON.stringify(prompts, null, 2))
    fs.writeFileSync(migratedFlag, JSON.stringify(migratedIds))
  }

  return prompts
}

export function writePromptsNarrador(userId: string, prompts: EstiloNarrador[]): void {
  const dir = getUserDir(userId)
  ensureDir(dir)
  fs.writeFileSync(path.join(dir, 'prompts-narrador.json'), JSON.stringify(prompts, null, 2))
}

// ── Storage quota ─────────────────────────────────────────────────────────────

function dirSizeBytes(dir: string): number {
  if (!fs.existsSync(dir)) return 0
  let total = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) total += dirSizeBytes(full)
    else try { total += fs.statSync(full).size } catch {}
  }
  return total
}

export function getUserStorageBytes(userId: string): number {
  return dirSizeBytes(getUserDir(userId))
}

export function getProjectStorageBytes(userId: string, projectId: string): number {
  return dirSizeBytes(getProjectDir(userId, projectId))
}

// Deletes generated media (images, audio, video, depth maps) but keeps proyecto.json
export function clearProjectMedia(userId: string, projectId: string): void {
  const dir = getProjectDir(userId, projectId)
  const mediaDirs = [
    path.join(dir, 'paso2', 'imagenes'),
    path.join(dir, 'paso3'),
    path.join(dir, 'paso4'),
    path.join(dir, 'paso1', 'miniaturas'),
  ]
  for (const d of mediaDirs) {
    if (!fs.existsSync(d)) continue
    for (const file of fs.readdirSync(d)) {
      fs.rmSync(path.join(d, file), { force: true })
    }
  }
  // Reset audio/image flags in proyecto.json
  const pFile = path.join(dir, 'proyecto.json')
  if (fs.existsSync(pFile)) {
    try {
      const p = JSON.parse(fs.readFileSync(pFile, 'utf-8'))
      if (p.paso3) { p.paso3.audioGenerado = false; delete p.paso3.filename }
      if (p.paso2?.imagenesVisuales) {
        p.paso2.imagenesVisuales = p.paso2.imagenesVisuales.map((img: { imagenGenerada?: boolean; nombreArchivo?: string; depthMapFile?: string }) => ({
          ...img, imagenGenerada: false, nombreArchivo: undefined, depthMapFile: undefined,
        }))
      }
      p.actualizadoEn = new Date().toISOString()
      fs.writeFileSync(pFile, JSON.stringify(p, null, 2))
    } catch {}
  }
}
