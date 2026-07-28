export interface EstiloNarrador {
  id: string
  emoji: string
  nombre: string
  prompt: string
  builtin?: boolean
}

// Detect length/duration mentions inside a narrator prompt.
// Duration is controlled by the project panel, so prompts should NOT dictate it.
// Returns the matched phrases (deduped) so the UI can warn the user.
export function detectLengthMentions(prompt: string): string[] {
  const NUMWORD = '(?:un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|treinta|cuarenta|cincuenta|cien|ciento|doscient[oa]s|trescient[oa]s|cuatrocient[oa]s|quinient[oa]s|seiscient[oa]s|setecient[oa]s|ochocient[oa]s|novecient[oa]s|mil)'
  const patterns: RegExp[] = [
    // digits or number-words followed (within a few words) by "palabras"
    new RegExp(`(?:\\d[\\d.,]*|\\b${NUMWORD}\\b)(?:[\\s\\wáéíóúñ]{0,40}?)\\s*palabras?`, 'gi'),
    // digits or number-words + minutos
    new RegExp(`(?:\\d+|\\b${NUMWORD}\\b)\\s*minutos?`, 'gi'),
    // digits + segundos
    /\d+\s*segundos?/gi,
    // explicit "duración ..." mentions
    /duraci[oó]n[^.\n]{0,40}/gi,
    // "X palabras" generic fallback (digit + palabras)
    /\d[\d.,]*\s*palabras?/gi,
  ]
  const found = new Set<string>()
  for (const re of patterns) {
    for (const m of prompt.matchAll(re)) {
      const s = m[0].trim().replace(/\s+/g, ' ')
      if (s) found.add(s)
    }
  }
  return [...found]
}

export const ESTILOS_BUILTIN: EstiloNarrador[] = [
  {
    id: 'motivacional',
    emoji: '🚀',
    nombre: 'Motivacional',
    builtin: true,
    prompt: 'Escribe el guión con un tono inspirador y motivacional. El narrador habla directo al espectador con energía y confianza. Usa frases de impacto, llamadas a la acción, historias de superación. Ritmo dinámico con picos emocionales de esperanza y determinación.',
  },
  {
    id: 'misterio',
    emoji: '🔮',
    nombre: 'Misterio / Suspenso',
    builtin: true,
    prompt: 'Escribe el guión con un tono de misterio y suspenso. El narrador revela información gradualmente, deja preguntas abiertas, crea intriga. Usa silencios implícitos, frases ambiguas, y giros que mantengan al espectador en tensión. El clímax debe ser revelador.',
  },
  {
    id: 'documental',
    emoji: '🎬',
    nombre: 'Documental',
    builtin: true,
    prompt: 'Escribe el guión con un tono de documental cinematográfico. El narrador es objetivo pero evocador, describe hechos con profundidad emocional. Usa contexto histórico, citas o datos cuando aplica. El ritmo es pausado y reflexivo con momentos de impacto.',
  },
]

// Formerly builtin, now treated as this user's own custom styles (seeded once into their
// local prompts-narrador.json by readPromptsNarrador so they keep them without being
// offered to other users as "incluido").
export const ESTILOS_LEGACY_CUSTOM: EstiloNarrador[] = [
  {
    id: 'traicion',
    emoji: '🔥',
    nombre: 'Historia de traición',
    prompt: 'Escribe el guión con un tono dramático e intenso de historia de traición. El narrador debe revelar poco a poco la traición, generar tensión emocional, usar frases cortas y contundentes en los momentos de clímax. El ritmo debe ser lento al inicio y acelerarse hacia el final. Usa giros narrativos inesperados.',
  },
  {
    id: 'comedia',
    emoji: '😂',
    nombre: 'Comedia',
    prompt: 'Escribe el guión con un tono cómico y ligero. El narrador usa humor, ironía, situaciones absurdas y timing cómico. Las frases son cortas y con remates. Incluye momentos de sorpresa humorística. El ritmo es rápido y entretenido.',
  },
  {
    id: 'educativo',
    emoji: '📚',
    nombre: 'Educativo / Informativo',
    prompt: 'Escribe el guión con un tono educativo y claro. El narrador explica conceptos de forma simple y progresiva, usa ejemplos concretos, analogías y estructura clara (problema → desarrollo → conclusión). El lenguaje es accesible pero preciso.',
  },
]
