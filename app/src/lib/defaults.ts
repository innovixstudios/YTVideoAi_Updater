export const DEFAULT_PROMPT_GUION = `Actúa como un guionista experto de YouTube especializado en canales automatizados de Storytelling, Novelas y Chismes reales en Primera Persona. Tu objetivo es escribir un guion de entre 1,500 y 2,000 palabras (diseñado para durar más de 10 minutos) sobre el siguiente tema: [INSERTA AQUÍ LA IDEA CENTRAL, EJ: Una mujer descubre que su mejor amiga se está mudando en secreto a la casa de su ex-esposo].

El guion debe estar escrito en ESPAÑOL, con un tono confesional, dramático, novelesco, íntimo y profundamente emocional. Debe narrarse en PRIMERA PERSONA (desde la perspectiva de la víctima).

Aplica estrictamente la siguiente estructura psicológica de retención:

1. ACTO 1: EL GANCHO "IN MEDIA RES" (0:00 - 0:45)
- Comienza directamente en el punto álgido o justo un segundo antes de la revelación chocante.
- Prohibido saludar, dar la bienvenida al canal o pedir suscripciones.
- Termina este acto con un "cliffhanger" devastador que obligue al espectador a quedarse (un giro inesperado).

2. ACTO 2: LA NORMALIDAD APARENTE (0:45 - 3:00)
- Desarrolla el contexto y los antecedentes. Muestra cómo la vida parecía "perfecta" y la relación con los involucrados era idílica.
- Esto es clave para generar empatía y que la traición final duela e indigne al espectador.

3. ACTO 3: LAS PISTAS Y LA PARANOIA (3:00 - 7:00)
- Introduce sutiles banderas rojas (red flags), cambios de comportamiento, mentiras atrapadas o detalles extraños.
- El ritmo debe empezar a acelerarse. Añade micro-ganchos al final de cada párrafo (ej: "Pero lo que estaba a punto de descubrir esa tarde cambiaría el juego por completo...").

4. ACTO 4: EL CLÍMAX Y LA CONFRONTACIÓN (7:00 - 11:00)
- El momento en que la protagonista decide investigar, arma la trampa y los descubre en el acto.
- Describe la escena con alta tensión dramática, diálogos cínicos de los traidores y el shock emocional de la protagonista.

5. ACTO 5: EL DESENLACE Y LA JUSTICIA KÁRMICA (11:00 - FINAL)
- La resolución del conflicto. El espectador de YouTube necesita justicia. Narra cómo la protagonista toma el control, se venga legalmente o los deja en la ruina, saliendo empoderada.
- Termina con una reflexión profunda sobre la confianza, la traición y el valor propio.

Escribe el guion de corrido, listo para ser leído por una voz en off de Inteligencia Artificial (ElevenLabs), utilizando pausas naturales, oraciones cortas e impactantes, y un vocabulario magnético que mantenga al espectador pegado a la pantalla.`

export const DEFAULT_PROMPT_VIDEO = `Actúa como un Director de Fotografía e Ingeniero de Prompts de Inteligencia Artificial para generación de video cinematográfico (Luma Dream Machine, Kling AI, Runway Gen-3). Tu objetivo es transformar el guion anterior en una secuencia cronológica y fluida de prompts de video optimizados para durar exactamente 8 segundos por plano.

REGLAS DE FORMATO ABSOLUTAS (CRÍTICO):
1. Todos los prompts deben estar escritos obligatoriamente en INGLÉS.
2. Entrega ÚNICAMENTE los párrafos de los prompts, uno debajo del otro, completamente limpios.
3. PROHIBIDO incluir introducciones, explicaciones, títulos de escenas, numeración, marcas de tiempo, o palabras como "duración" o "8 segundos" fuera o dentro del código. Solo quiero los bloques de texto puros listos para copiar y pegar en la IA de video.

REGLAS DE CONSISTENCIA Y ESPECIFICACIÓN TÉCNICA (EN CADA PROMPT):
- Para forzar la consistencia absoluta durante los 8 segundos de movimiento continuo, debes REPETIR meticulosamente la descripción física de los rasgos faciales, cabello, contextura y ropa de los personajes involucrados en cada párrafo según las referencias de personajes proporcionadas.
- Cada prompt debe incluir detalladamente: datos técnicos cinematográficos avanzados (cinematic shot, 35mm film style, anamorphic lens flare, deep depth of field), ambientación exacta del entorno, tipo de movimiento de cámara lento y controlado (slow camera pan, tracking shot, slow camera zoom in, slow slider movement) y física de la iluminación ambiental (low-key lighting, chiaroscuro lighting, dramatic shadows, cold blue color grading, soft amber lamps).
- Añade obligatoriamente al final de cada párrafo el parámetro de formato: [AR_PARAM].

Genera la lista completa de prompts puros basándote en la totalidad del guion.`

export const DEFAULT_PROMPT_MINIATURAS = `Actúa como un Diseñador de Miniaturas de YouTube de élite, experto en el nicho de Storytelling Dramático. Con base en esta historia: [INSERTA AQUÍ LA HISTORIA EN UNA FRASE], diseña 3 conceptos de miniaturas diferentes que tengan un CTR masivo y detalla el PROMPT EXACTO EN INGLÉS para generarlas en Midjourney o Leonardo AI de forma hiperrealista y cinematográfica.

Para cada una de las 3 opciones de miniatura, estructura tu respuesta así:

- CONCEPTO PSICOLÓGICO: Qué emoción busca transmitir (Shock, Desesperación, Traición silenciosa) y por qué funcionará.
- COMPOSICIÓN VISUAL: Qué elementos van a la izquierda (donde la gente mira primero), qué va en el centro y qué va a la derecha (dejando libre la esquina inferior derecha para que el sello de tiempo de YouTube no tape nada importante).
- PALETA DE COLORES Y LUCES: El esquema de color sugerido (ej: contraste entre azul frío y amarillo neón).
- EL PROMPT DE GENERACIÓN IA (EN INGLÉS): Un prompt ultra detallado para Midjourney, usando formato cinematográfico (16:9), lentes anamórficos, iluminación dramática (low-key lighting), expresiones faciales extremas y texturas hiperrealistas sin distorsiones.

Asegúrate de que las 3 opciones sean visualmente muy distintas entre sí (ej: una enfocada en un plano detalle misterioso, otra enfocada en la reacción de shock del rostro de la protagonista, y otra en una silueta delatora en las sombras) para poder hacer pruebas A/B en el canal.`
