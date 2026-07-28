export interface EstiloVisual {
  id: string
  label: string
  emoji: string
  promptSuffix: string
  negative?: string
  /** What to depict in the auto-generated cover thumbnail (subject/scene) — style itself always comes from promptSuffix. */
  coverPrompt?: string
  /** Fixed protagonist character description tied to this style. When set, new projects created
   *  with this estilo use this prompt verbatim for the main character instead of letting the AI
   *  invent one — so a "signature character" (e.g. a specific stickman design) stays identical
   *  across every project that uses this style. Left empty, AI generates the character as usual. */
  personajePrompt?: string
  /** When set, REPLACES the auto-generated concept prompt used to render a thumbnail image for
   *  projects using this estilo — the user's own fixed prompt for that style's thumbnails.
   *  Falls back to the system's concept prompt when left empty. */
  miniaturaPrompt?: string
  /** Marks this style as photoreal/live-action-looking (vs. cartoon/anime/illustrated/etc) — the
   *  ONLY thing that gates whether Modo Masivo's "Personajes" multi-select (real character-bank
   *  photos) is offered for a Diálogos/Drama lote using this style. There's no way to infer this
   *  automatically for the user's own custom styles (Mis Estilos) — it's set explicitly, off by
   *  default, per style. */
  esRealista?: boolean
}

export const ESTILOS_VISUALES: EstiloVisual[] = [
  {
    id: 'realista',
    label: 'Realista',
    emoji: '📷',
    promptSuffix: 'cinematic photorealistic, shot on Sony A7III, 8K ultra detail, natural lighting, film grain',
    esRealista: true,
  },
  {
    id: 'cartoon',
    label: 'Cartoon',
    emoji: '🎨',
    promptSuffix: 'cartoon illustration, bold black outlines, flat solid colors, Pixar-inspired 3D cartoon style, clean and playful',
  },
  {
    id: 'comic',
    label: 'Cómic',
    emoji: '💥',
    promptSuffix: 'comic book art style, bold black ink outlines, halftone dot shading, dynamic composition, Marvel/DC inspired, high contrast',
  },
  {
    id: 'acuarela',
    label: 'Acuarela',
    emoji: '🖌️',
    promptSuffix: 'watercolor illustration, soft wet brush strokes, pastel and muted tones, textured paper background, delicate washes of color',
  },
  {
    id: 'render3d',
    label: '3D Render',
    emoji: '🧊',
    promptSuffix: '3D CGI render, Blender/Cinema4D style, soft volumetric lighting, smooth surfaces, subsurface scattering, physically based rendering',
  },
  {
    id: 'noir',
    label: 'Noir',
    emoji: '🎬',
    promptSuffix: 'film noir style, black and white, deep shadows, high contrast chiaroscuro, 1940s cinematic, dramatic low-key lighting',
  },
  {
    id: 'pixel',
    label: 'Pixel Art',
    emoji: '👾',
    promptSuffix: 'pixel art style, 16-bit retro game aesthetic, limited color palette, crisp pixelated edges, no anti-aliasing',
  },
  {
    id: 'ilustracion',
    label: 'Ilustración',
    emoji: '✏️',
    promptSuffix: 'editorial illustration style, detailed ink drawing with flat color fills, modern graphic novel aesthetic, expressive linework',
  },
]

// Formerly builtin, now treated as this user's own custom styles (seeded once into their
// local estilos-visuales.json by readEstilosVisuales) so they keep them without being
// offered to other users as "incluido".
export const ESTILOS_VISUALES_LEGACY_CUSTOM: EstiloVisual[] = [
  {
    id: 'stickman',
    label: 'Stickman',
    emoji: '🖊️',
    promptSuffix: `2D minimalist stickman illustration, heavy hand-drawn ink style. CHARACTER RULES: stickmen with perfect round heads, solid rectangular torsos, thick uniform limbs ending in paddle hands and feet. Differentiate characters with simplified clothing patterns (horizontal stripes, basic checks drawn on torso), iconic line accessories (cap, glasses, bow tie, backpack — all thick lines only), size differences for hierarchy. Facial expressions: two dot eyes + simple line mouth and brows only (arched=surprise, downward=sad, U-curve=happy). LINEWORK: all lines bold black uniform thickness, clean ink finish, no brush texture variation, no line weight variation. OBJECTS & ENVIRONMENT: sparse minimalist, only narrative-essential elements, complex objects reduced to simplest geometric shapes, no material textures. Always include a clear ground line to anchor figures. MOTION: add speed lines and action swooshes for movement scenes. EMOTION BUBBLES: floating simple icons above characters (hearts, lightning bolts, stars, question marks) — no text, icons only. PANEL: thick black border frame around entire image. COLOR: near-monochromatic, black on aged cream/pale beige background, soft dark vignette on edges, subtle paper texture. Maximum ONE flat solid accent color per scene (no gradients, contained within strokes). ONOMATOPOEIA: integrate bold block-letter sound effects (CRASH! ZIP! BOOM!) as part of the scene composition when action occurs`,
  },
  {
    id: 'anime',
    label: 'Anime',
    emoji: '🎌',
    promptSuffix: 'anime illustration style, Studio Ghibli inspired, vibrant colors, clean cel shading, detailed backgrounds, expressive characters',
  },
  {
    id: 'anime-high-school',
    label: 'Anime High School',
    emoji: '🏫',
    promptSuffix: `High School DxD anime art style. Maintain the original pose, facial features, and overall composition from the reference image, but fully transform the aesthetic to match the official Kuoh Academy universe.

The art style must feature bold and clean line art, vibrant and highly saturated colors, dynamic cell shading, and the characteristic expressive, large, and glossy eyes seen in the anime. The character's hair should be rendered with sharp, detailed strands and bright highlights. Replace the clothing with the official Kuoh Academy school uniform: a black blazer with white trim accents over a white button-up shirt and a distinct red ribbon tie.

Masterpiece, official anime key visual, style of TNK and Passione animation studios, 8k resolution, crisp quality, flawless anatomy, fantasy anime aesthetic, highly detailed texturing.`,
  },
]

export function getEstilo(id: string, userEstilos?: EstiloVisual[]): EstiloVisual {
  // User overrides (same id) take precedence
  if (userEstilos?.length) {
    const override = userEstilos.find(e => e.id === id)
    if (override) return override
  }
  return ESTILOS_VISUALES.find(e => e.id === id) ?? ESTILOS_VISUALES[0]
}

export function getAllEstilos(userEstilos?: EstiloVisual[]): EstiloVisual[] {
  if (!userEstilos?.length) return ESTILOS_VISUALES
  const overrideMap = new Map(userEstilos.map(e => [e.id, e]))
  // Builtins with overrides applied + custom-only user styles
  const merged = ESTILOS_VISUALES.map(b => overrideMap.get(b.id) ?? b)
  const customOnly = userEstilos.filter(e => !ESTILOS_VISUALES.find(b => b.id === e.id))
  return [...merged, ...customOnly]
}
