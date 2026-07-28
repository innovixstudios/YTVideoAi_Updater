export interface EstiloMiniatura {
  id: string
  emoji: string
  nombre: string
  prompt: string
  builtin?: boolean
}

export const MINIATURAS_BUILTIN: EstiloMiniatura[] = [
  {
    id: 'dramatico',
    emoji: '🎭',
    nombre: 'Storytelling dramático',
    builtin: true,
    prompt: `Actúa como un Diseñador de Miniaturas de YouTube de élite, experto en el nicho de Storytelling Dramático. Con base en esta historia, diseña 3 conceptos de miniaturas diferentes que tengan un CTR masivo y detalla el PROMPT EXACTO EN INGLÉS para generarlas en Midjourney o Leonardo AI de forma hiperrealista y cinematográfica.

Para cada una de las 3 opciones de miniatura, estructura tu respuesta así:
OPCIÓN [número]: [Título llamativo de la miniatura]
CONCEPTO: [Descripción breve del concepto visual]
PROMPT: [Prompt detallado en inglés para la IA de imágenes]
TEXTO EN MINIATURA: [Texto corto y poderoso para superponer]
COLORES DOMINANTES: [Paleta de colores recomendada]`,
  },
  {
    id: 'clickbait',
    emoji: '😱',
    nombre: 'Shock / Clickbait emocional',
    builtin: true,
    prompt: `Eres un experto en miniaturas virales de YouTube con enfoque en impacto emocional inmediato. Genera 3 conceptos de miniaturas que provoquen FOMO, shock o curiosidad extrema basándote en esta historia.

Para cada opción:
OPCIÓN [número]: [Título impactante]
CONCEPTO: [Elemento visual de mayor impacto/sorpresa]
PROMPT: [Prompt en inglés para generación hiperrealista con cara/reacción extrema]
TEXTO EN MINIATURA: [Texto corto máximo 5 palabras, mayúsculas]
COLORES DOMINANTES: [Colores llamativos, alto contraste]`,
  },
  {
    id: 'misterio',
    emoji: '🔮',
    nombre: 'Misterio / Intriga',
    builtin: true,
    prompt: `Eres diseñador de miniaturas especializado en contenido de misterio e intriga. Crea 3 conceptos de miniaturas que generen curiosidad irresistible y sensación de secreto basándote en esta historia.

Para cada opción:
OPCIÓN [número]: [Título con pregunta o dato parcial]
CONCEPTO: [Elemento visual que sugiere sin revelar]
PROMPT: [Prompt en inglés con iluminación oscura, sombras dramáticas, composición misteriosa]
TEXTO EN MINIATURA: [Pregunta intrigante o fragmento incompleto]
COLORES DOMINANTES: [Tonos oscuros, morados, azules profundos]`,
  },
  {
    id: 'motivacional',
    emoji: '🚀',
    nombre: 'Motivacional / Éxito',
    builtin: true,
    prompt: `Eres un especialista en miniaturas de contenido motivacional y de éxito. Diseña 3 conceptos de miniaturas que transmitan poder, transformación y aspiración basándote en esta historia.

Para cada opción:
OPCIÓN [número]: [Título de transformación o logro]
CONCEPTO: [Visual de contraste antes/después o de empoderamiento]
PROMPT: [Prompt en inglés con iluminación épica, colores vibrantes, composición dinámica]
TEXTO EN MINIATURA: [Frase de impacto, máximo 4 palabras]
COLORES DOMINANTES: [Dorado, naranja, rojo, azul eléctrico]`,
  },
  {
    id: 'cinematico',
    emoji: '🎬',
    nombre: 'Cinematográfico',
    builtin: true,
    prompt: `Eres un director de arte especializado en miniaturas de estilo cinematográfico premium. Crea 3 conceptos de miniaturas con estética de película basándote en esta historia.

Para cada opción:
OPCIÓN [número]: [Título de portada de película]
CONCEPTO: [Composición cinematográfica de alta producción]
PROMPT: [Prompt en inglés estilo poster de película, cinematografía profesional, bokeh, 8K]
TEXTO EN MINIATURA: [Texto mínimo estilo título de película]
COLORES DOMINANTES: [Paleta cinematográfica: teals, naranjas, monocromático]`,
  },
]
