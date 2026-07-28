export type Language = 'es' | 'en' | 'pt'
export type AspectRatio = '16:9' | '9:16'
export type ProjectStatus = 'paso1' | 'paso2' | 'paso3' | 'paso4' | 'completado'

export interface Personaje {
  nombre: string
  descripcion: string
  prompt: string
  imagenFile?: string
}

export interface Locacion {
  nombre: string
  descripcion: string
  prompt: string
}

export interface Prop {
  nombre: string
  descripcion: string
  prompt: string
}

export interface Paso1Data {
  guia: string
  /** 1-2 line factual/setting anchor extracted once from the idea/guion — "época, lugar, tema"
   *  (e.g. "Guerra en el Japón feudal, samuráis, siglo XVI" or "Océano Atlántico, pez veloz de
   *  aguas abiertas"), deliberately WITHOUT visual-style words (those come from Estilo Visual).
   *  Injected into every VEO S/Drama prompt-generation batch so generic/unnamed recurring
   *  elements (soldiers, fish, a crowd — anything not a registered Personaje/Locación) stay
   *  anchored to the same setting across fragments and across batches, instead of drifting. */
  contexto?: string
  personajes: Personaje[]
  locaciones: Locacion[]
  props: Prop[]
  titulosSEO: string[]
  titulosMiniatura: string[]
  descripcion: string
  etiquetas: string
  guion: string
  guionAprobado: boolean
  conceptosMiniaturas?: MiniaturaConcept[]
  seoHistorial?: {
    titulosSEO?: string[][]
    titulosMiniatura?: string[][]
    descripcion?: string[]
    etiquetas?: string[]
  }
}

export interface ImagenVisual {
  index: number
  inicioSeg: number
  finSeg: number
  linea?: string
  descripcion: string
  prompt: string
  personajesReferenciados: string[]
  locacionReferenciada?: string
  imagenGenerada: boolean
  nombreArchivo?: string
  depthMapFile?: string
}

export interface VideoPromptShot {
  prompt: string
  inicioSeg: number
  finSeg: number
}

export interface Paso2Data {
  duracionPorImagen: number
  imagenesVisuales: ImagenVisual[]
  totalShots: number
  sceneBreakdown?: string[]
  videoPrompts?: VideoPromptShot[]
}

export interface TranscriptSegment {
  text: string
  start: number
  end: number
}

export interface Paso3Data {
  voiceId: string
  nombreVoz: string
  audioGenerado: boolean
  nombreArchivo?: string
  transcriptSegments?: TranscriptSegment[]
  transcriptAprobado?: boolean
}

export interface EditorClip {
  id: string
  src: 'image' | 'recurso' | 'video'
  filename: string
  duracion: number
  motion: MotionEffect
  transition: TransitionType
  colorGrade: ColorGrade
  depthMapFile?: string
  linea?: string
  origIndex?: number
  /** VEO S only: this clip's own per-fragment narration audio file (played alongside the video). */
  audioFile?: string
  /** VEO S only: whether the video's OWN embedded audio track is muted. Narration audio (audioFile)
   *  always plays regardless — this only controls the imported video clip's own sound. */
  muted?: boolean
}

export interface Paso4Data {
  videoGenerado: boolean
  nombreArchivo?: string
  timeline?: EditorClip[]
}

export type ProyectoModo = 'clasico' | 'veoS' | 'variable' | 'continuidad' | 'drama'

// ── VEO S pipeline (script → fixed ~8s fragments → per-fragment audio + prompts → externally
// generated video clips imported into the editor, matched to fragments by numeric order) ──

export interface VeoSFragment {
  index: number
  linea: string
  inicioSeg: number
  finSeg: number
  duracion: number
  wordCount: number
  audioGenerado: boolean
  nombreArchivoAudio?: string
  imagenPrompt?: string
  videoPrompt?: string
  imagenGenerada?: boolean
  nombreArchivoImagen?: string
  videoImportado: boolean
  nombreArchivoVideo?: string
  /** True when nombreArchivoVideo is actually a still image uploaded in place of a missing
   *  video clip — the exporter loops it as a static frame for the fragment's duration instead
   *  of treating it as a normal video stream. */
  videoEsImagen?: boolean
  /** Whether the imported video clip's OWN embedded audio track is muted on playback/export.
   *  The per-fragment narration (nombreArchivoAudio) always plays regardless. Undefined is
   *  treated as true (muted) to preserve the original export behavior for older projects. */
  muted?: boolean
  /** Modo 'drama' only — the scene heading (INT/EXT LUGAR - DÍA/NOCHE) this fragment belongs to.
   *  Used to lock a consistent lighting/palette "look" across every fragment of the same scene
   *  when generating video prompts, and to group fragments for display. */
  escena?: string
  /** Modo 'drama' only — whether this fragment is an acción (action) beat, a diálogo (spoken
   *  line) beat, or 'mixed' (several consecutive action/dialogue beats packed into the same 8s
   *  plano — see splitGuionDrama's packer). Drama has no separate narration/TTS step: Veo 3.1
   *  generates the video WITH the voice performance baked in, so 'linea' here is what gets
   *  embedded in the video prompt (quoted dialogue or described action, or — when 'mixed' —
   *  several ACCIÓN:/DIÁLOGO: tagged lines joined with newlines), not narration read aloud by
   *  this app. */
  tipoBeat?: 'accion' | 'dialogo' | 'mixed'
  /** Modo 'drama' only — which personaje speaks this line, when tipoBeat is 'dialogo'. Unset when
   *  tipoBeat is 'mixed' (multiple/no single speaker) — personaje names are still embedded
   *  inline in 'linea' as @tags for each DIÁLOGO: line. */
  personajeHabla?: string
}

export interface VeoSData {
  voiceId?: string
  nombreVoz?: string
  fragmentos: VeoSFragment[]
  totalFragmentos: number
  promptsGenerados: boolean
}

export interface ShortCandidato {
  id: string
  /** Range of existing fragment/plano indices to reuse verbatim — nothing is re-cut or
   *  regenerated, just a subset of what's already on disk concatenated together. */
  startIndex: number
  endIndex: number
  titulo: string
  razon: string
  exportado?: boolean
  nombreArchivo?: string
}

export interface TrailerData {
  /** Punchy hook narration written by the model — new voice, doesn't spoil the ending. */
  guion?: string
  /** Existing fragment/plano indices (not necessarily consecutive) picked as the muted visual
   *  backdrop for the narration — same "reuse what's already made" rule as ShortCandidato. */
  segmentIndices?: number[]
  voiceId?: string
  nombreVoz?: string
  ttsProvider?: string
  audioGenerado?: boolean
  nombreArchivoAudio?: string
  exportado?: boolean
  nombreArchivo?: string
}

export interface MusicTrack {
  id: string
  nombreArchivo: string
  nombre: string
  volumen: number // 0..2, 1 = original
}

export interface AudioMix {
  vozVolumen?: number       // 0..2, 1 = original — narration track
  recursosVolumen?: number  // 0..2, 1 = original — imported video clips' own embedded audio
  musica?: MusicTrack[]
}

export interface Proyecto {
  id: string
  nombre: string
  idea: string
  duracionSegundos: number
  idioma: Language
  aspectRatio: AspectRatio
  estiloVisual?: string
  estiloNarrador?: string
  estiloMiniaturas?: string
  /** Pipeline variant: 'clasico' (default, this app's existing image+editor pipeline), 'veoS'
   *  (script → fixed ~8s fragments → per-fragment audio/image/video prompts, video clips
   *  generated externally and imported into the editor), or 'variable' — same pipeline as
   *  'veoS' (own duplicated routes/views under /api/veos-variable and PasoVeoSVar*View, VEO S
   *  itself is untouched) but fragments run 10-25s, grouped by however much a topic naturally
   *  takes instead of a fixed 8s cut — for content like landscape/establishing shots where one
   *  image needs to hold much longer than 8s, or 'continuidad' — same pipeline as 'variable'
   *  (own routes under /api/veos-continuidad and PasoVeoSContinuidad*View, Variable itself
   *  untouched) built for long-form (10-20+ min) narratives: the script isn't allowed to
   *  summarize to hit a target length, and personajes/locaciones carry a stricter "ficha de
   *  coherencia" (exact wardrobe/hair/palette) so the same character/place reads as visually
   *  identical across many consecutive fragments. */
  modo?: ProyectoModo
  /** Existing "Mis Personajes" asset chosen at creation as the protagonist — when set, the
   *  script-generation routes use this asset's prompt/image verbatim instead of inventing a
   *  new character, so a reusable character stays identical across projects. */
  personajeAssetId?: string
  /** Chosen at project creation — when true, script generation (generateScript/analyzeScript)
   *  is told to reuse matching "Mis Personajes" library assets (by name) for ANY personaje,
   *  locación, or prop the story calls for, not just the protagonist. Matched personajes also
   *  get the asset's reference image copied in, same as personajeAssetId already does for one. */
  usarLibreriaAssets?: boolean
  status: ProjectStatus
  creadoEn: string
  actualizadoEn: string
  paso1?: Paso1Data
  paso2?: Paso2Data
  paso3?: Paso3Data
  paso4?: Paso4Data
  veoS?: VeoSData
  /** Modo 'variable' data — same VeoSData/VeoSFragment shape as veoS, kept in a separate field
   *  so the two pipelines never touch each other's saved data even for the same account. */
  veoSVariable?: VeoSData
  /** Modo 'continuidad' data — same VeoSData/VeoSFragment shape as veoS. */
  continuidad?: VeoSData
  /** Modo 'drama' data — screenplay-driven acting mode: scenes with acción/diálogo beats, one
   *  fragment per beat (8s each), no separate audio step (Veo 3.1 bakes voice/dialogue into the
   *  generated video itself). Same VeoSData/VeoSFragment shape, using the drama-only fields on
   *  VeoSFragment (escena/tipoBeat/personajeHabla). */
  drama?: VeoSData
  /** AI-picked "best hook" ranges (existing fragments/planos, nothing new generated) for the
   *  Shorts step — populated automatically right after the main video export finishes, or
   *  on-demand via the "Analizar" button for projects that predate this feature. */
  shortsCandidatos?: ShortCandidato[]
  /** Trailer step data (script, chosen backdrop segments, narration audio, final export) — lives
   *  in the Shorts step as a second tab since it's the same kind of post-export reuse tool. */
  trailer?: TrailerData
  storageBytes?: number
  audioMix?: AudioMix
  /** Set when this project was created by Modo Masivo — groups it under that Lote's "folder"
   *  card on the dashboard instead of listing it loose. Projects created any other way never
   *  have this field. */
  loteId?: string
}

// ── Modo Masivo (hidden — Alt+numpad 252123) — batch-creates dozens/hundreds of short videos
// unattended: idea → guion → fragmentos → prompts → sent to an external Veo-automation program
// as one combined numbered prompt list, then watches a folder for the rendered clips and
// assembles/exports each project automatically as its clips finish appearing. ──────────────

export interface LoteIdea {
  id: string
  titulo: string
  idea: string
  proyectoId?: string
  /** Global clip-number range this idea's fragments occupy in the combined prompt list sent to
   *  Veo — assigned only once fragmentación/prompts are done for every idea in the lote, since
   *  the real fragment count per idea isn't known until then. */
  startIndex?: number
  endIndex?: number
  estado: 'pendiente' | 'proyecto_creado' | 'prompts_listos' | 'enviado' | 'exportado' | 'error'
  error?: string
  /** Which step actually failed when estado is 'error' — lets the UI offer a retry button for
   *  just that step instead of always redoing guion+audio+prompts from scratch. Unset means the
   *  error predates this field (older lote) or happened before any step-specific try/catch. */
  errorFase?: 'guion' | 'audio' | 'prompts' | 'export'
  /** Set true while the import+export step is actually running for this idea, cleared right
   *  after — guards against two overlapping watcher ticks (a slow ffmpeg export can easily run
   *  past the 60s poll interval) both picking up the same 'enviado' idea and exporting it twice. */
  procesando?: boolean
  /** Filename of the finished video inside the lote's export/ folder (see uniquePath in
   *  lib/masivo-export.ts — may not match sanitizeFilename(titulo) exactly if a name collision
   *  appended " (2)" etc). Lets the UI open/reveal the exact file instead of guessing its name. */
  exportFilename?: string
}

export interface Lote {
  id: string
  nombre: string
  modo: 'narracion' | 'dialogo' // narracion → modo 'veoS' project, dialogo → modo 'drama' project
  duracionSegundos: number // target per video, already rounded to a multiple of 8
  estiloVisual?: string
  /** @deprecated superseded by personajeAssetIds — kept only so old saved lotes still parse. */
  personajeAssetId?: string
  /** "Mis Personajes" assets the user picked as the pool available to this lote's stories — only
   *  offered (and only meaningful) for modo 'dialogo' with a photoreal estilo (EstiloVisual.
   *  esRealista). Per idea, the script-writer is told to reuse whichever of these fit that
   *  specific story (none, one, or several) instead of inventing every character fresh — see
   *  generar-automatico's use of buildLibraryReuseBlock/reconcileLibraryAssets scoped to this
   *  list. Unlike the old personajeAssetId, this is NOT one fixed protagonist for the whole lote. */
  personajeAssetIds?: string[]
  /** Which "Estilo Narrador" (built-in or user-saved custom prompt, same list a regular VEO S
   *  project's guion step offers) drives the tone/voice of every idea's guion — only meaningful
   *  for modo 'narracion' (drama always writes a real screenplay regardless). Unset uses the
   *  same default template a regular project falls back to when nothing is picked. */
  estiloNarradorId?: string
  idioma: Language
  aspectRatio: AspectRatio
  /** Voice used to synthesize every fragment's narration audio — required for modo 'narracion'
   *  (drama has no separate audio step, Veo bakes it in). Not set until crear-lote picks one. */
  voiceId?: string
  nombreVoz?: string
  ttsProvider?: TTSProvider
  /** Base folder the user picked at creation — NOT where clips actually land (see videosDir). */
  folderPath: string
  /** `<folderPath>/lote-<id>/videos` — created at lote creation, one per lote so two bulks
   *  sent to the same base folderPath never collide/overwrite each other's numbered clips.
   *  Passed as `carpeta` to the Veo-automation controller so it points Veo Studio's own output
   *  folder here before pasting prompts. The watcher (procesar route) reads clips from here, and
   *  writes each idea's finished export next to it, in `<folderPath>/lote-<id>/export`. */
  videosDir: string
  ideas: LoteIdea[]
  creadoEn: string
  actualizadoEn: string
  status: 'ideas' | 'generando' | 'enviado_veo' | 'completado'
}

export type STTProvider = 'gemini' | 'elevenlabs' | 'whisper' | 'sherpa'
export type TTSProvider = 'elevenlabs' | 'externo'

export interface EdgeVoice {
  id: string
  name: string
  locale: string
  gender: string
}

export interface Config {
  geminiApiKey: string
  elevenLabsApiKey: string
  huggingFaceApiKey?: string
  deepseekApiKey?: string
  textProvider?: 'gemini' | 'deepseek'
  geminiImagenModel: string | null
  geminiTextModel: string | null
  promptGuion: string | null
  promptMiniaturas: string | null
  promptVideo: string | null
  sttProvider: STTProvider
  ttsProvider: TTSProvider
  /** Which installed local voice (Piper or Kokoro voice id) to use when ttsProvider is 'piper'/'kokoro'. */
  localVoiceId?: string
  customEstilos?: import('@/lib/estilos').EstiloVisual[]
  /** Global "end screen" — an image or video appended after every exported video (any mode:
   *  Clásico, VEO S, Variable), configured once in Configuración → Exportación. An image uses
   *  duracionSegundos as its hold time; a video plays for its own real length. */
  pantallaFinal?: PantallaFinal
}

export interface PantallaFinal {
  nombreArchivo: string
  esVideo: boolean
  /** Only meaningful when esVideo is false — how long to hold the still image, in seconds. */
  duracionSegundos?: number
}

export type MotionEffect = 'none' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'ken-burns' | 'parallax'
export type TransitionType = 'cut' | 'crossfade' | 'zoom-blur'
export type ColorGrade = 'none' | 'cinematic' | 'warm' | 'cool' | 'bw' | 'vintage'

export interface ShotConfig {
  index: number
  duracion: number
  motion: MotionEffect
  transition: TransitionType
  colorGrade: ColorGrade
}

export interface MiniaturaConcept {
  numero: number
  conceptoPsicologico: string
  composicionVisual: string
  paletaColores: string
  prompt: string
  imagenGenerada?: boolean
  /** @deprecated kept for old projects generated before nombreArchivos (multi-variant) existed */
  nombreArchivo?: string
  /** Up to 2 image variants generated per concept, so the user can pick a favorite. */
  nombreArchivos?: string[]
}

export interface ElevenLabsVoice {
  voice_id: string
  name: string
  category: string
  labels: Record<string, string>
  preview_url?: string
}
