# Changelog

Registro de qué cambió en cada versión — copiar la sección correspondiente en las notas del
Release de GitHub antes de publicarlo (`electron-updater` muestra ese texto en el diálogo de
"Actualización lista").

## 0.1.7

- **Fix crítico**: los proyectos y las API keys guardadas se borraban al instalar una
  actualización o al desinstalar. Ahora viven fuera de la carpeta de instalación
  (`app.getPath('userData')`), y lo que ya estaba en la ubicación vieja se migra automáticamente
  al abrir esta versión.
- **Fix**: la barra de progreso al exportar video en VEO S volvía a 0% entre fragmento y
  fragmento en vez de subir de forma continua.
- Barra de progreso (con porcentaje) también en la primera generación de prompts, no solo al
  regenerar.

## 0.1.22

- **Fix: Modo Masivo automático mandaba imágenes en vez de videos.** Un fix anterior (pensado para
  el flujo manual de un proyecto suelto) se aplicó por error también acá — Masivo automático no
  genera imágenes intermedias en Framely, así que ahora siempre manda el `videoPrompt` (la
  animación de 8s) a la pestaña de video de Veo Studio, nunca el `imagenPrompt` a la de imágenes.
- **Modo Masivo: selector de personajes rediseñado.** Antes era una pared de chips siempre visible
  con selección única (un protagonista fijo para todo el lote). Ahora: solo aparece en Diálogos
  (Drama) con un estilo marcado como "realista" (nuevo check en Mis Estilos), es un popup con
  buscador y selección múltiple, y la IA elige por historia (ninguno, uno, o varios) de los que
  elegiste — ya no fuerza el mismo personaje en todos los videos del lote.
- **Nuevo tag "Estilo de arte"** en Mis Personajes (realista/anime/cartoon/3d) — mismo patrón que
  los demás tags, clasificado solo al importar y filtrable. Default "realista" para prompts que
  no especifican otra cosa (los 400 ya importados quedan como realistas automáticamente).
- **Vincular carpeta de imágenes** en Mis Personajes: pegás la ruta de una carpeta en tu PC y
  el programa lee las imágenes de ahí (sin copiarlas/subirlas) y las asocia al personaje cuyo
  nombre de archivo coincide con el alias (ej. `Camila.png` → personaje "Camila"). Cuando ese
  personaje se usa en un proyecto, ahí sí se copia una vez a la carpeta del proyecto (para que
  el proyecto quede autocontenido y no se rompa si después movés/borrás el original).
- **Nuevo tag "rol" (protagonista/antagonista)** en Mis Personajes — además de edad/género/etnia/
  nivel económico, ahora se clasifica si el personaje se ve carismático/protagónico o
  siniestro/villano, filtrable igual que los demás tags. Se suma un segundo banco de 200
  personajes (100 protagonistas atractivos + 100 antagonistas que se ven malvados) para
  completar el primer banco de 200 que era todo gente "neutral".
- **Banco de personajes reutilizables**: "Mis Personajes" ahora permite **importar en bloque**
  (botón "Importar personajes", pega texto o sube un .txt con formato `Nombre.` + prompt por
  bloque) — cada uno se clasifica automáticamente por IA en edad/género/etnia/nivel económico,
  filtrable/buscable en la grilla. Al generar un guion con "mantener los mismos personajes"
  activado, si la librería supera 15 personajes se hace primero una preselección barata (solo
  catálogo nombre+tags) antes de embeber los prompts completos — evita mandar cientos de
  descripciones completas en cada generación. Incluye un banco inicial de 200 personajes variados
  (niños/jóvenes/adultos/ancianos × latino/coreano/afro/caucásico/árabe/sudasiático × pobre/medio/
  rico) listo para importar.
- **El texto del prompt de personaje (el que se copia/ve en Paso 1) ahora dice explícitamente que
  es una sola imagen dividida en dos paneles** (primer plano izq. + cuerpo completo der., fondo
  blanco) — antes solo describía al personaje, sin mencionar la división, útil para pegar en
  herramientas externas (Veo Studio, Nana Banana). Se agrega en código al crear el personaje y al
  regenerarlo. La generación interna de Framely (2 llamadas + ffmpeg) ignora esa instrucción
  puntual ya que sigue garantizando la división por su cuenta.
- **Ficha de personaje: prueba de generación en 1 sola llamada** (diptych primer plano + cuerpo
  completo en una imagen, separados por línea vertical) en vez de generar 2 imágenes y componerlas
  con ffmpeg. Si esa llamada falla o no devuelve imagen, cae automáticamente al método anterior
  (2 llamadas + composición) — sin perder la confiabilidad previa.
- **Fix: "Regenerar" personaje no daba fondo blanco** en proyectos con estilos visuales dramáticos
  (ej. escultura de yeso sobre fondo negro, texto flotante, chiaroscuro). La descripción del
  personaje guardaba el estilo COMPLETO de la historia — incluyendo fondo/iluminación/texto —
  y esa info competía con el fondo blanco al generar la imagen de referencia. Ahora al regenerar
  el prompt del personaje solo se incorpora la técnica de render (textura/línea/color) aplicada
  al propio personaje, nunca fondo, luz de escena, texto en pantalla ni grano/glow — y el
  constraint de fondo blanco es más explícito rechazando esos elementos si igual aparecen.
- **Ficha de personaje: el plano derecho ahora es cuerpo completo (de pies a cabeza, con calzado
  visible)**, no "plano americano" cortado a la rodilla — igual al formato de referencia
  (primer plano + cuerpo entero fondo blanco).
- **Botón "Enviar a Veo" en VEO S, VEO S Variable y VEO S Continuidad** (ya existía solo en Drama).
  Cada modo tiene pestañas imagen/video — el botón aparece en cada una y envía lo que corresponde.
- **Fix: los prompts de imagen se mandaban a la pestaña equivocada de Veo Studio.** VEO S / Variable
  / Continuidad generan un prompt de imagen (frame de referencia) y uno de video por separado, pero
  el envío automático mandaba el prompt de imagen a "Video Generation" en vez de "Image Generation".
  Ahora el prompt de imagen va a `generar/image` y el de video a `generar` — corregido también en
  el reenvío manual y el envío automático del modo Masivo.
- **Fix: "reescribir guion VEO S" fallaba con "DeepSeek no devolvió texto ... finishReason:length"**
  y quedaba la idea en error permanente (reintentar repetía el mismo fallo). Ahora si DeepSeek
  gasta todo el límite de tokens pensando y no devuelve texto, se divide el bloque a la mitad y
  se reintenta cada mitad por separado — recuperación automática, sin intervención manual.
- **Fix: guiones con asteriscos/markdown** (`**negrita**`, etc.) colándose en el texto narrado y
  arruinando el video. Ahora se fuerza en código (no solo en el prompt) que el guion final nunca
  tenga símbolos de markdown — solo texto y puntuación normal.
- **Modo Masivo más rápido**: audio y prompts de cada idea ahora se generan en paralelo (los
  prompts no necesitan el audio terminado, solo la fragmentación). El envío final a Veo sigue
  siendo uno solo combinado, recién cuando TODAS las ideas tienen sus prompts listos.
- **Contexto global del video** para mantener consistencia entre planos (ej. no que salgan
  soldados de épocas distintas en el mismo video de guerra) — al generar el guion, ahora también
  se extrae una línea corta de "contexto" (época/lugar/tema, ej. "Guerra en el Japón feudal,
  samuráis, siglo XVI" o "Océano Atlántico, pez veloz de aguas abiertas") SIN palabras de estilo
  visual (eso ya lo cubre Estilo Visual aparte). Ese contexto se inyecta en TODOS los llamados de
  generación de prompts (VEO S, Variable, Continuidad, Drama, Masivo) — no solo en el primer
  lote — así los elementos genéricos sin nombre propio (soldados, tripulación, animales, multitud)
  quedan anclados a la misma ambientación en vez de reinventarse plano a plano.
- **Fix planos de 8s subdesarrollados en VEO S**: el empaquetador de fragmentos podía dejar una
  oración corta (3-4 palabras) sola en su propio plano de 8s, solo por orden — si la oración
  anterior ya llenaba el cupo de palabras, la siguiente corta no entraba y arrancaba plano nuevo
  aunque hubiera encajado perfecto con cualquiera de sus vecinas. Ahora, después de armar los
  fragmentos, se hace una segunda pasada que fusiona cualquier plano notablemente corto con el
  vecino que le entre (por duración y por palabras), en vez de dejarlo solo y vacío.
- **Modo Drama ahora apunta 90% diálogo / 10% acción**: antes no había ninguna proporción — el
  guion podía salir con demasiados beats de puro "ACCIÓN" (contextualización) en vez de
  desarrollar la historia a través de lo que los personajes realmente dicen. Instrucción nueva:
  ACCIÓN solo para abrir escena, un giro físico importante, o una reacción puntual — nunca como
  relleno entre líneas de diálogo.
- **Fix**: "Reescribir personaje" bloqueaba TODO (texto + imagen) si faltaba API key de Gemini,
  aunque el usuario tuviera DeepSeek configurado para texto — porque también regenera la imagen
  de referencia, y esa parte siempre necesita Gemini (única API de imágenes de la app; DeepSeek
  es solo texto). Ahora reescribe el texto igual con el proveedor que tengas configurado, y solo
  se salta la imagen (avisando) si falta la key de Gemini, en vez de bloquear todo.
- **Fix**: "Reescribir personaje" guardaba el texto nuevo correctamente pero la pantalla seguía
  mostrando el viejo — el campo editable es un estado local aparte que solo se inicializa una vez
  al montar, y nunca se sincronizaba después de reescribir (sí se sincronizaba en "Reemplazar
  personaje", ahí faltaba solamente en esta acción).
- **Fix: personaje con nombre femenino descrito como hombre (y viceversa)** — la regla de
  "protagonista por defecto masculino" (solo pensada para cuando el género del narrador/
  protagonista es realmente ambiguo) se estaba aplicando también a personajes SECUNDARIOS con
  nombre explícito. Ahora hay una regla aparte: todo personaje que no sea el protagonista debe
  coincidir con el género que su propio nombre implica (Ana/María = mujer, Juan/Carlos = hombre),
  nunca por defecto a masculino.
- **Fix imagen de referencia de personaje**: la composición de dos tomas (primer plano + cuerpo)
  venía en cuadrado 1:1, apretando ambas vistas sin espacio real para ver el detalle. Ahora es
  horizontal (16:9) y la segunda toma es "plano americano" (desde la rodilla/muslo hacia arriba)
  en vez de cuerpo completo — mismo pedido, menos recorte forzado. Orden fijo: primer plano a la
  IZQUIERDA, plano americano a la DERECHA.
- **Fix real (forzado por código) de la imagen de referencia**: pedirle al modelo UNA imagen con
  dos tomas compuestas (primer plano + plano americano) seguía fallando — perdía contra la
  descripción atmosférica del personaje sin importar cuánto se reforzara la instrucción. Cambiado
  de raíz: ahora se generan DOS imágenes SEPARADAS y simples (una sola toma, fondo blanco, cada
  una), tarea mucho más confiable para el modelo, y se unen con ffmpeg en código (izquierda =
  primer plano, derecha = plano americano) — el layout queda garantizado sin depender de que el
  modelo obedezca instrucciones de composición.
- **Selector "Estilo de guion" en Modo Masivo** — mismo mecanismo que un proyecto normal (guion
  motivacional, misterio, documental, traición, o cualquier prompt propio guardado en
  Configuración → Prompts), antes nunca expuesto ahí — Masivo siempre caía al guion por defecto
  sin importar el estilo que el usuario quisiera. Solo aplica a modo narración (Drama siempre
  escribe guion de cine real, sin importar lo que se elija acá).
- **Fix**: el prompt de imagen de personajes/locaciones/props salía en español al generar el
  guion por primera vez, pero en inglés al usar "Reescribir personaje" — inconsistente. La
  generación original no especificaba idioma para esos campos y heredaba el idioma general del
  proyecto; "Reescribir" nunca tuvo ese problema porque no hereda esa instrucción. Ahora los tres
  campos de prompt (personajes/locaciones/props) siempre se generan en inglés desde el principio,
  igual que el resto de los prompts de imagen/video de la app.
- **Botón "Descargar personajes (.txt)"** en la pestaña Personajes del guion — un párrafo por
  personaje, formato "Nombre. Descripción completa", mismo estilo de export por párrafo que los
  demás prompts.
- **Fix Drama: el prompt final tenía saltos de línea y espacio en blanco** entre el bloque
  técnico (Format/Style/.../Audio) y la parte de CHARACTERS/SCENE/CUT — quedaba partido en
  varias líneas en vez de un solo párrafo continuo listo para pegar en Veo Studio. Ahora se
  colapsa todo a un párrafo único (saltos de línea → espacio).
- **Drama: varios beats (acción/diálogo) ahora se empaquetan en un solo plano de 8s** cuando
  entran cómodos — antes cada línea de ACCIÓN o DIÁLOGO del guion era SIEMPRE su propio plano
  aunque fuera una frase de 3 palabras, dejando planos vacíos/subdesarrollados. Ahora se agrupan
  (nunca cruzando de escena) mientras el diálogo combinado no pase de ~13 palabras habladas — la
  acción no cuenta contra ese tope porque no ocupa tiempo hablado, Veo solo graba voz en el
  diálogo. El plano combinado sigue soportando multi-CUT (ya existente) para cubrir cada
  línea empaquetada dentro de esos mismos 8 segundos.
- **Fix crítico: `SyntaxError: Expected ',' or '}' after property value in JSON`** al generar
  guiones largos (ej. Drama de 10 min) — el guion viene como un string gigante dentro del JSON de
  respuesta, y cuando incluye diálogo entre comillas (`dice "hola" a María`), el modelo a veces
  olvida escapar esas comillas internas, cerrando el string antes de tiempo y rompiendo el resto
  del parseo. Ahora se repara automático: por cada comilla suelta encontrada dentro de un string,
  se decide si es el cierre real (el siguiente carácter es `,` `}` `]` `:` o fin de texto) o
  comilla de contenido que el modelo olvidó escapar — en ese caso se escapa sola, sin cortar nada.
- **Fix**: "reescribir guion VEO S" (el paso que re-puntúa el guion en frases cortas de ≤13
  palabras) fallaba con `DeepSeek no devolvió texto ... finishReason:length` en guiones largos —
  el pedido necesitaba casi tanto texto de salida como de entrada (reproduce el guion casi
  textual, solo re-puntuado), y para guiones largos eso superaba el límite de 8192 tokens de
  salida de DeepSeek, viniendo truncado sin texto usable. Ahora se parte en bloques por párrafo
  (bajo un umbral seguro) y se re-puntúa cada uno por separado, sin importar qué tan largo sea
  el guion completo.
- **Botones "Abrir carpeta" y "Reproducir" por cada video exportado en Modo Masivo** — en la
  lista de ideas completas, al lado del video ya listo. Abre el explorador de Windows con el
  archivo seleccionado, o lo lanza directo en el reproductor de video por defecto.
- **Nuevo modo de proyecto: Drama/Diálogos** — para historias con actuación real (personajes que
  hablan, no un narrador). Pensado para resolver el problema de "la historia va corriendo": en
  vez de un narración continua que resume eventos, el guion es un guion de cine de verdad
  (escenas con encabezado INT/EXT LUGAR - DÍA/NOCHE, líneas de ACCIÓN y DIÁLOGO), y cada
  acción/línea de diálogo es su propio plano de 8s — nada se resume en un solo plano.
  - **Sin soliloquios**: solo lo que un personaje dice en voz alta o lo que pasa físicamente en
    pantalla, nada de monólogo interno.
  - **Sin paso de audio/TTS**: Veo 3.1 genera el video CON la voz del personaje adentro (lip-sync
    incluido) a partir del prompt — no hace falta generar ni subir audio por separado, el paso
    de "Voz/Audio" directamente no aparece en este modo.
  - **Prompts por escena, no por plano suelto**: antes de escribir los prompts de sus planos, se
    fija una vez la iluminación/paleta/ambiente de la escena (derivada del estilo visual del
    proyecto) — todos los planos de esa escena la mantienen, y solo cambian encuadre/lente/
    movimiento de cámara y el diálogo/acción específico de cada uno.
  - **Exportación de prompts en formato numerado por párrafo** (`1. <prompt completo>`, uno por
    plano) en vez del formato de narración de los demás modos — listo para pegar uno a uno en
    Veo 3.1.
  - Mismo aislamiento total de rutas/vistas que Variable/Continuidad (`/api/veos-drama/*`,
    `PasoVeoSDrama*View.tsx`) — cero riesgo para Clásico/VEO S/Variable/Continuidad, que quedan
    sin tocar. Shorts y Trailer funcionan igual para proyectos en este modo.
- **Fix Drama**: los prompts de video venían sin el bloque técnico completo (Formato/Estilo/
  Iluminación/Color/Cámara/Piel/Actuación/Física/Composición/Continuidad/Técnico/Audio) — el
  modelo lo "adaptaba" y terminaba perdiéndolo o parafraseándolo hasta volverlo irreconocible.
  Ahora ese bloque se genera una sola vez por escena y se pega en código a cada plano, así nunca
  se pierde. Multi-CUT (2-3 tomas rápidas dentro de los mismos 8s) ahora solo aparece cuando el
  plano realmente lo necesita — un plano con diálogo denso se queda en un solo CUT continuo.
- **Fix**: los `@tag` de personajes/locaciones en Drama arrastraban puntuación del nombre
  original (ej. `@restaurante_'el_secreto'`) — ahora se limpia todo menos letras/números antes de
  armar el tag.
- Imagen de referencia de personaje ahora genera dos tomas lado a lado (primer plano + cuerpo
  completo) en vez de solo una pose de cuerpo completo, para que quede más clara la cara.
- **Fix**: DeepSeek retiró `deepseek-chat`/`deepseek-reasoner` — se usa `deepseek-v4-flash` ahora.
- **Fix crítico de guiones cortos (Masivo y VEO S en general)**: un proyecto de 1:30 (12 planos)
  terminaba con 27-56 fragmentos en vez de 12. Causa: el cálculo de palabras objetivo asumía
  ~140 palabras/minuto de narración, pero el fragmentador de VEO S tope cada plano de 8s en 13
  palabras (~97.5 palabras/minuto real) — un guion del tamaño "correcto" para la duración
  hablada se re-fragmentaba en muchos más pedazos cortos de los esperados. Ahora el guion se
  trunca (en código, al final de la oración más cercana) al tamaño real que caben los planos de
  8s, aplicado a cualquier proyecto en modo VEO S, no solo a Masivo.
- **Fix Masivo**: el registro de narración ya no fuerza tono confesional en primera persona por
  default — usa la voz que mejor le quede a la idea (primera persona, tercera persona, o narrador
  objetivo), a menos que la idea sea explícitamente una confesión personal.
- Modo Masivo automático: ahora procesa 5 ideas en paralelo (antes una por una) — mismo trabajo
  total, ~5x más rápido en reloj de pared. Lista de ideas ahora se actualiza en vivo durante la
  generación (antes se quedaba congelada en "pendiente" hasta el final).
- **Botón de cancelar** agregado en: generación automática de Masivo, y exportación de video en
  los 5 modos (Clásico, VEO S, Variable, Continuidad, Drama) — corta el proceso en curso
  (incluyendo el ffmpeg activo) en vez de tener que esperar a que termine o cerrar la app.
- "Enviar a Veo" (vía el programa de automatización) agregado al lado de "Exportar prompts
  (.txt)" en el paso de prompts de VEO S/Drama — el botón de exportar manual se mantiene igual.
- **Exportación de video más rápida** en los 5 modos:
  - Los planos/fragmentos ya no se renderizan uno por uno — hasta 3 en paralelo (eran
    independientes entre sí hasta el concat final, así que no había razón real para serializarlos).
  - Detección automática de encoder por hardware (NVENC/QSV/AMF) con una prueba real de encode
    de 1 frame al arrancar la exportación (no solo mirar si `ffmpeg -encoders` lo lista, porque
    eso no confirma que el driver/GPU realmente funcione) — usa el más rápido disponible y cae a
    libx264 (software) si no hay ninguno. Sin cambios visibles para el usuario, solo más rápido
    en máquinas con GPU.
- **Fix crítico de exportación (VEO S / Variable / Continuidad)**: cada plano usaba `-shortest`
  al mezclar el clip importado con la narración — cuando la línea de narración de ese plano era
  corta (una frase corta de 4-5 palabras, ~2s de habla), el clip completo de 8s se TRUNCABA a
  esos ~2s, perdiendo casi todo el video importado. Ahora cada plano usa su `duracion` fija como
  límite real (`-t`), así que un plano con narración corta se exporta completo con silencio
  después de que termina de hablar, en vez de cortarse junto con el audio.
- **Fix**: `procesar/route.ts` (watcher de Masivo) descartaba el resultado de la exportación sin
  leerlo — si fallaba, siempre mostraba "La exportación no terminó de generar el video" sin decir
  por qué. Ahora se parsea la respuesta real (JSON de error o el último evento del stream ndjson)
  y se muestra el motivo específico.
- **Fix**: "Enviar a Veo" mandaba los prompts todos pegados en un solo párrafo (unidos con un
  salto de línea simple) — el programa de automatización espera una línea en blanco entre cada
  prompt, igual que el .txt de exportación manual. Corregido en las dos rutas que envían a Veo
  (botón manual y el automático de Modo Masivo).
- **Carpetas de Modo Masivo en el dashboard**: los proyectos que crea un lote de Masivo ya no
  aparecen sueltos entre el resto — se agrupan en una card de carpeta con el nombre del lote y la
  cantidad de videos adentro. Click para entrar y ver solo esos proyectos, con botón de volver.
  Borrar la carpeta borra el lote Y todos sus proyectos de una — antes había que borrarlos uno
  por uno. Proyectos creados fuera de Masivo (manual) siguen sueltos como siempre.
- **Portada automática para VEO S/Variable/Continuidad/Drama**: estos modos no tienen imágenes
  de paso2 como Clásico, así que su miniatura en el dashboard era siempre un degradé genérico.
  Ahora, al terminar de exportar, se saca un frame del video (con ffmpeg) y se usa como portada
  si no hay una imagen propia.
- **Botón "Cancelar espera" en Modo Masivo**: cuando una idea se queda esperando para siempre un
  clip que nunca aparece en la carpeta (Veo falló en silencio, nombre de archivo distinto, etc.),
  antes no había forma de salir de ese estado más que abandonar la página. Ahora se puede marcar
  esas ideas como canceladas y cerrar el lote.
- **Botón "Elegir carpeta"** en la config de Modo Masivo, al lado del campo de la carpeta de
  clips de Veo — abre el selector nativo de Windows en vez de tener que escribir/pegar la ruta a
  mano (el campo de texto sigue ahí, copiable, para quien prefiera pegar la ruta directo).
- **Fix crítico: audio de narración nunca se generaba en Modo Masivo** — cada fragmento se
  marcaba con `audioGenerado: true` sin haberse sintetizado ningún archivo real, así que la
  exportación reventaba mucho más tarde con `TypeError [ERR_INVALID_ARG_TYPE]: path must be of
  type string. Received undefined`. Ahora Masivo pide elegir una voz (ElevenLabs o programa
  externo) antes de crear el lote, y genera el audio real de cada plano igual que el paso de
  audio de un proyecto normal — mismo costo registrado, misma sincronización de duración real.
  Drama no se ve afectado (Veo ya graba la voz dentro del clip, sin paso de audio propio).
- Poll de "esperando clips" de Masivo (cada 15s) ahora tolera fallos de red transitorios en vez
  de quedarse en un estado inconsistente sin avisar — solo muestra error tras 3 fallos seguidos.
- **Progreso detallado por idea en Modo Masivo**: como se procesan 5 ideas a la vez, una sola
  línea de estado no alcanzaba para saber qué estaba haciendo cada una. Ahora cada fila de la
  lista muestra su paso real en vivo (generando guion, dividiendo en planos, generando audio,
  generando prompts) en vez de un estado genérico congelado.
- **Si no encuentra el programa de voces o el controlador de Veo Studio, ya no falla** — antes
  tirar error si el programa no estaba abierto en ese momento. Ahora esa idea (o el envío final a
  Veo) queda en espera, revisando cada 5s, y muestra "esperando el programa de voces/controlador
  de Veo Studio (no encontrado) — abrilo para continuar" hasta que lo detecta y sigue solo. El
  resto de las ideas en curso no se ven afectadas mientras una espera.
- **Carpeta propia por tanda de Masivo** — cada lote ahora crea `<carpeta elegida>/lote-<id>/`
  con `videos/` y `audios/` adentro, en vez de tirar todo en la misma carpeta base. Antes, correr
  dos tandas seguidas con la misma carpeta hacía que los clips numerados de la segunda pisaran a
  los de la primera (ambas empezando en 1.mp4). Los videos exportados de cada tanda también
  quedan en su propio `lote-<id>/export/`, no mezclados entre tandas.
- **Contrato nuevo del controlador de Veo Studio**: ahora se le manda JSON (`{carpeta, prompts}`)
  en vez de texto plano, y se usa `/generar` o `/generar/character` según el modo (narración vs.
  drama con `@personaje`). Lo primero que hace el controlador es apuntar la carpeta de salida de
  Veo Studio a `lote-<id>/videos` antes de pegar los prompts, así los clips caen donde Framely los
  espera sin que el usuario tenga que configurar nada en Veo Studio a mano.
- **Revisión de clips cada 1 minuto en vez de 15s** (cada clip tarda ~15-25s en renderizarse, así
  que revisar tan seguido era puro desperdicio) — con contador regresivo visible en pantalla para
  saber cuánto falta para la próxima revisión.
- **Fix**: elegir voz ya no es obligatorio en Masivo cuando el proveedor es "Tu programa" —
  ElevenLabs sí necesita un voice_id real (no tiene concepto de "voz actual"), pero el programa
  externo puede tener su propio motor/voz por defecto ya configurado en su propia interfaz; dejar
  el selector vacío ahora significa "usá lo que ya tengas puesto" en vez de bloquear la creación
  del lote.
- **Fix**: el botón "Tu programa" en el selector de voz de Masivo solo aparecía si Framely
  detectaba el programa corriendo justo al cargar la página — si lo abrías después, o el chequeo
  fallaba, el botón directamente no existía y quedabas atrapado con ElevenLabs. Ahora el botón
  siempre está — el chequeo en vivo (repetido cada 5s) solo pinta un punto verde/rojo al lado
  para que sepas si lo detecta o no, sin bloquear la elección.
- **Log de Modo Masivo automático** (`lote-<id>/log.txt`, junto a `videos/`/`audios/`/`export/`):
  cada decisión real queda registrada con hora — qué proveedor de voz usó cada idea, qué URL le
  pegó al programa de audio y cuánto le mandó, si tuvo que esperar porque no lo detectó, qué
  mandó al controlador de Veo (carpeta + cantidad de prompts) y cualquier error. Para poder ver
  qué hizo realmente sin depender de la consola del servidor (invisible dentro de Electron).
- **Botón "Ver log"** en la pantalla de Modo Masivo — muestra ese mismo log.txt en pantalla, en
  vivo mientras corre, sin tener que ir a buscarlo al explorador de Windows.
- **Botón "Reintentar" por idea** cuando queda en error — resetea esa idea puntual (borra su
  proyecto parcial) y la vuelve a procesar desde cero (guion → planos → audio → prompts) sin
  tocar las demás ideas del lote ni crear un lote nuevo. La numeración de planos para Veo
  continúa donde había quedado, no pisa los clips ya numerados de otras ideas.
- **Botón "Reenviar a Veo"** a nivel de lote — reenvía el combinado de prompts ya generado
  (ideas en 'enviado'/'exportado') al controlador de Veo Studio sin regenerar nada, para cuando
  el primer envío no llegó a destino (controlador cerrado, etc.).
- Estados de cada idea ahora distinguen audio y video explícitamente ("Audio ✓ · Prompts ✓",
  "Audio ✓ · Video enviado...") en vez de un texto genérico.
- **Log ahora en una ventana modal** dentro de la app (antes era un panel inline) — botón "Ver
  log" en Modo Masivo.
- **Reintentos separados por paso, no todo el proceso de nuevo**: cada idea con error ahora
  ofrece el botón correcto según dónde falló realmente —
  - "Reintentar audio": si falló generando el audio o los prompts, retoma desde ahí (guion y
    planos ya existentes NO se rehacen).
  - "Reintentar exportar": si falló el import/export de los clips (ej. archivo faltante), lo
    reintenta al toque, sin esperar el próximo chequeo de 1 minuto.
  - "Reintentar" (completo): solo para cuando falló antes de tener planos — ahí sí se borra el
    proyecto parcial y se arranca de cero.
  Antes solo existía el reintento completo, que rehacía guion+audio+prompts aunque el problema
  hubiera sido, por ejemplo, un ffmpeg que no encontró un archivo al exportar.
- **Fix real del programa de audio externo ("Tu programa")**: el contrato viejo mandaba el texto
  y esperaba el audio de vuelta en la misma respuesta HTTP (un ZIP) — el programa real
  (Local TTS Studio) funciona distinto: le decís una carpeta (`outDir`) y él mismo escribe los
  MP3 ahí, confirmando con la lista de archivos. Reescrito en los 4 lugares que generan audio por
  lotes (VEO S, Variable, Continuidad, Masivo) para mandarle la carpeta del propio proyecto como
  `outDir` en vez de intentar desempacar un ZIP que nunca iba a llegar. `voiceId` también pasó a
  ser opcional en todos lados — vacío usa la voz/motor por defecto que ya tengas configurado en
  el programa.
- **Fix "Reenviar a Veo" no aparecía / no hacía nada cuando el lote se quedaba trabado en
  "esperando enviarse a Veo"**: pasaba cuando el proceso se interrumpía (app cerrada para
  reconstruir, por ejemplo) justo antes de numerar y mandar los prompts — la idea quedaba con
  audio y prompts listos pero SIN nunca llegar a esa etapa, y el botón solo se mostraba si el
  lote ya había llegado a "enviado". Ahora el botón aparece apenas hay algo listo para mandar
  (sin importar si el envío original nunca se completó), y numera esas ideas sueltas antes de
  reenviar.
- **Fix crítico: video exportado dos veces (archivos duplicados "(2).mp4")** — el watcher de 60s
  no esperaba a que terminara el tick anterior antes de arrancar el siguiente. Si un export
  tardaba más de 1 minuto (normal en clips grandes), el tick de al lado arrancaba en paralelo
  sobre la MISMA idea, la importaba y exportaba dos veces (una a veces fallaba por choque de
  archivos, la otra terminaba bien) — de ahí el "error pero igual exportó bien, y después lo
  volvió a exportar". Arreglado en dos capas: el frontend ya no dispara un tick nuevo si el
  anterior sigue en curso, y el backend además marca cada idea como "procesando" mientras dura su
  export, así que aunque algo más dispare un segundo intento en paralelo, se frena solo.
- **Fix**: "Reenviar a Veo" marcaba la idea como enviada pero nunca prendía la revisión automática
  de la carpeta cada 1 minuto — el chequeo solo arranca cuando el estado del LOTE (no de la idea)
  es "enviado a Veo", y esta ruta nunca lo actualizaba. Ahora sí, así que después de reenviar
  arranca solo a buscar los clips.

- **VEO S / Variable / Continuidad: ya se puede generar los prompts de imagen/video sin generar
  el audio primero** — antes el paso de Prompts quedaba bloqueado hasta terminar el audio de
  todos los fragmentos, aunque los prompts nunca necesitaron el archivo de audio en sí (solo el
  texto y la duración estimada del fragmento, que ya existen desde que fragmentás). Ahora se
  desbloquea apenas terminás la fragmentación. El Editor sigue pidiendo el audio real, porque
  ahí sí se usa para armar la línea de tiempo.
- **Fix: preview de ElevenLabs faltaba en VEO S/Variable/Continuidad** — el paso de audio de
  estos 3 modos no tenía forma de escuchar las voces de ElevenLabs antes de generar (Clásico sí
  la tenía). De paso, el botón "Cargar voces" tenía muy poco contraste, casi invisible — ambos
  arreglados en las 3 vistas.
- **Fix: el selector de estilo visual de un personaje mostraba el estilo equivocado** al abrir
  la pestaña Personajes — si el estilo elegido al crear el proyecto era uno personalizado (no
  uno de los predefinidos), la lista completa de estilos todavía no había cargado en el primer
  render, y el selector caía en el primer estilo predefinido por defecto en silencio. Ahora se
  autocorrige en cuanto termina de cargar la lista completa, sin pisar una elección manual real.
- **Nuevo modo de proyecto: Continuidad** — para videos largos (10-20+ min) sin acelerar el
  ritmo narrativo y con personajes/locaciones visualmente consistentes en decenas de fragmentos
  seguidos.
  - **Guion sin resumir**: mínimo de palabras según la duración pedida (~120 palabras/minuto),
    pero sin techo — si la historia da para más, el modelo sigue desarrollándola en vez de
    cerrarla apurado. Instrucción explícita de expandir diálogo/subtexto/microacciones dentro de
    la misma escena antes de saltar a otra.
  - **Ficha de coherencia más estricta**: los prompts de personajes/locaciones ahora piden
    valores exactos y sin ambigüedad (color de pelo, prendas, paleta) en vez de descripciones
    aproximadas, ya que se reusan tal cual en muchos más fragmentos que en Variable/VEO S. De
    paso, las locaciones (antes de solo lectura) ahora también son editables en el paso de
    revisión del guion — corrige cualquier detalle antes de fragmentar.
  - Mismo troceado dinámico de Variable (10-25s) y mismo aislamiento total de rutas/vistas
    (`/api/veos-continuidad/*`, `PasoVeoSContinuidad*View.tsx`) — cero riesgo para Clásico, VEO S
    o Variable, que quedan sin tocar.
- **Generar el audio en otro programa**: ahora se puede exportar el texto de la narración y
  después subir los audios ya generados, en vez de depender solo de los motores TTS de la app.
  - **Clásico**: botón "Descargar guion" en el paso de audio — ya existía "sube tu propio
    audio" para cargar el resultado.
  - **VEO S y Variable**: botón "Exportar texto (.txt)" con todos los fragmentos numerados
    (`#1`, `#2`...), y "Subir audios de la carpeta" que empareja por el número del archivo
    (1.mp3, 2.mp3…) igual que ya funciona con los videos — soporta carga parcial. Si el audio
    generado externamente no es mp3 (wav, m4a, etc.), se convierte automáticamente.
- **Nueva herramienta: Shorts** — nuevo paso "Shorts" después del Editor/exportación final, en
  los 4 modos. La IA analiza el guion ya generado y elige los mejores momentos (los más virales
  o con más gancho) sin cortar nada nuevo: solo reusa los fragmentos/planos que ya existen.
  - **Previsualización antes de exportar**: cada candidato se puede reproducir dentro de la app
    (recortado/rellenado a 9:16) antes de decidir exportarlo.
  - **Proyectos viejos**: botón "Analizar" manual para generar candidatos sobre proyectos ya
    terminados.
  - **Proyectos nuevos**: el análisis corre automáticamente apenas termina la exportación del
    video principal — no hace falta tocar nada.
  - Cada short exportado agrega la misma pantalla final configurada en Exportación (siempre en
    formato 9:16, sin importar el aspecto del video original).
- **Nueva herramienta: Trailer** — pestaña nueva dentro del paso Shorts, en los 4 modos. La IA
  escribe un guion corto (15-60s) que genera intriga sin spoilear el final e invita a ver el
  video completo, y elige 4-8 planos/fragmentos ya hechos (no necesariamente seguidos) para usar
  como fondo silenciado.
  - Se narra con una voz nueva — mismo selector de voz (ElevenLabs, Edge, Piper, Kokoro,
    Windows) que el resto de la app, con preview antes de generar.
  - El fondo se arma y, si la narración dura más que el metraje elegido, se repite en loop hasta
    completarla. Termina con la misma pantalla final configurada en Exportación.
- **Fix: los Shorts (VEO S/Variable/Continuidad) se cortaban a la duración del video importado
  en vez de la duración real de la narración** — cuando el clip importado era más corto que su
  fragmento (ej. 8s de video contra una línea de guion más larga), el audio se cortaba a la
  mitad. Ahora el video se repite en loop hasta cubrir toda la narración, igual que ya funcionaba
  en la exportación principal.
- **Fix: flash negro entre cortes en Shorts y Trailer** — el paso final de unión usaba copia
  directa de stream, y pequeños desfases de timestamp entre segmentos generaban un frame negro
  en cada corte. Ahora se re-codifica esa unión.
- **Shorts: ahora se puede elegir cuántos candidatos generar** (3, 5, 8, 10 o 15) en vez de
  siempre 3.
- **El Trailer también renderiza siempre vertical (9:16)**, escalando y recortando la imagen
  para llenar el alto completo sin distorsionar — antes respetaba el aspecto del proyecto
  original y podía quedar con barras negro (pad) en vez de ocupar todo el cuadro.
- **Nuevo proveedor de voz: "Tu programa"** — conecta con un programa externo (propio, corriendo
  en la misma PC) que genera las voces, sin configurar nada: si ese programa está abierto y
  responde en el puerto acordado, la opción aparece sola en el selector de voz (Clásico, VEO S,
  Variable, Continuidad y Trailer); si no está corriendo, simplemente no se muestra. Antes de
  enviar el pedido se verifica la conexión en vivo (no solo al abrir la pantalla). En VEO S/
  Variable/Continuidad se manda un solo pedido por lote con todas las líneas numeradas (mismo
  formato que la exportación de narración) y el programa devuelve todos los audios juntos en un
  ZIP, en vez de un pedido por fragmento.
- **Nuevo: Modo Masivo (oculto)** — crea decenas/cientos de videos cortos (15s, 1min o 1:30,
  siempre en múltiplos de 8s) en automático, sin tocar nada del flujo normal de la app.
  - **Acceso**: sin link en ningún lado — mantené Alt y tocá 2,5,2,1,2,3 en el numpad desde
    cualquier pantalla.
  - **Chat de configuración**: elegís duración, narración (VEO S) o diálogos (Drama), estilo
    visual, personaje, idioma/formato, y describís el tema — un solo pedido genera 50-300 ideas
    distintas, editables/borrables antes de arrancar cualquier cosa.
  - **Modo manual**: agarra una idea y te deja probarla paso a paso en el flujo normal, para
    confirmar que el estilo/personaje/ritmo salen bien antes de soltar el lote completo.
  - **Modo automático**: por cada idea — guion, división en planos de 8s, prompts — sin pausas.
    Al terminar todas, arma UN solo pedido con los prompts de TODO el lote numerados de corrido
    y se lo manda a un programa externo de automatización de Veo Studio (otro proyecto, conectado
    por el mismo tipo de puente cero-config que las voces, puerto propio).
  - **Watcher de carpeta**: mientras Framely queda abierto, revisa la carpeta elegida cada 15s —
    apenas TODOS los clips de una idea aparecen (matcheados por número), los importa y exporta
    solo, dejando el video final en una subcarpeta `export/` con el **título del video como
    nombre de archivo** (no número) — listo para que una herramienta de subida a redes lo agarre
    directo por el nombre.
- **Fix: el paso de Prompts (VEO S/Variable/Continuidad) seguía bloqueado con "Audio requerido"**
  aunque ya se había desbloqueado en el navegador de pasos para poder generarlos sin audio
  primero — quedaba una pantalla de bloqueo residual en la vista misma que contradecía eso. Ahora
  generá los prompts usando la duración estimada de la fragmentación si todavía no hay audio, o
  la duración real ya ajustada si el audio ya se generó — con un aviso no bloqueante cuando falta.
- **Se sacaron los motores de voz locales (Piper, Kokoro, Windows SAPI) y Edge TTS** — quedan
  solo ElevenLabs y "Tu programa". Simplifica el selector de voz y saca de la app la
  descarga/gestión de modelos de voz local (Configuración → Voces locales desapareció). La
  transcripción offline (Sherpa STT) no se toca, sigue funcionando igual.
- **Se sacó el carrusel de bienvenida (onboarding)** al abrir la app por primera vez — ahora
  arranca directo en la pantalla de login, sin pasos intermedios.
- **Fix: prompts de imagen/video en Modo Variable salían en español** en vez de inglés. La
  función que arma esos prompts es la misma que usa VEO S clásico y ya pedía inglés
  explícitamente, pero los fragmentos de Variable llevan mucho más texto narrado (10-25s contra
  ~8s) — con tanto texto en español de por medio, el modelo a veces terminaba "arrastrado" a
  seguir en español también en los prompts. Reforzado con un recordatorio explícito justo antes
  de pedir la respuesta (donde el modelo le presta más atención), y sacada una mención vieja de
  "~8 segundos" que ya no aplicaba a este modo.
- **Fix: transcripción local offline daba "El modelo se descargó pero no se encontraron los
  archivos esperados"**. Dos bugs reales apilados:
  - `unbzip2-stream` (una de las dos librerías que descomprimen el modelo) faltaba por completo
    del paquete instalado — mismo problema de siempre (funciona en desarrollo, el empaquetado no
    lo copia), arreglado forzándolo explícito igual que los demás casos previos.
  - El `strip` de la extracción (para sacar la carpeta contenedora del modelo) simplemente no
    funciona en esta versión de la librería — reproducido igual con el paquete normal y con el
    empaquetado, no es cosa de Electron esta vez. Arreglado extrayendo tal cual viene y moviendo
    los archivos a mano al lugar correcto. Verificado con los 4 archivos del modelo reales.
- **Nueva sección "Pantalla final"** en Configuración → Exportación: subís una imagen o un video
  una sola vez (ej. un "Suscribite" o el logo de cierre) y se agrega automáticamente al final de
  CUALQUIER video que exportes — Clásico, VEO S o Variable, sin tener que hacer nada por
  proyecto. Si es imagen, elegís cuántos segundos se mantiene en pantalla; si es video, se usa
  su propia duración tal cual. Verificado generando videos de prueba reales con ambos casos.
- **Fix crítico: motores de voz locales rotos en la app instalada**. Dos bugs reales, confirmados
  con las capturas de error:
  - **"External buffers are not allowed"** al descargar una voz Piper (o el modelo de
    transcripción local nuevo) — Electron rechaza escribir a disco los bloques de datos tal como
    llegan de la descarga (memoria "externa"), algo que nunca aparece corriendo en desarrollo,
    solo en la app empaquetada. Se copian a un buffer normal antes de escribir.
  - **Kokoro fallaba con "The operating system cannot run %1" sobre `onnxruntime_binding.node`**:
    el build de Windows no forzaba arquitectura, y `onnxruntime-node`/`sherpa-onnx` solo traen
    binarios de 64 bits — si el instalador salía de 32 bits (o mixto), esos módulos nativos no
    pueden cargar nunca. Ahora el build de Windows fuerza 64 bits explícitamente. De paso, la
    carga de Kokoro (`@huggingface/transformers`/`kokoro-js`) tenía el mismo problema de Turbopack
    mutilando el nombre del módulo que ya habíamos arreglado para sherpa-onnx-node — mismo arreglo
    aplicado acá.
  - **Fix real del bug anterior**: el intento con Function-constructor no alcanzaba — verificado
    directamente en el bytecode compilado, Next.js sigue interceptando CUALQUIER referencia a
    `@huggingface/transformers`/`kokoro-js` (aunque esté oculta detrás de un `Function`) y la
    redirige a un chunk con nombre hasheado que no existe en runtime. La solución real es la
    misma que ya usábamos para sherpa-onnx-node: `require()` a través de `eval` — ambos paquetes
    tienen una build CJS real por debajo de su `"type": "module"`, así que esto sí la esquiva por
    completo (confirmado leyendo el bytecode compilado y corriendo el build standalone real).
  - **Fix real #3**: esconder el `require` de Turbopack también lo esconde del rastreador de
    archivos que arma el `node_modules` del paquete final — sin declarar ambos paquetes en
    `outputFileTracingIncludes`, quedaban afuera del instalado ("Cannot find module
    '@huggingface/transformers'"), aunque ya no saliera mutilado el nombre. Forzados ahí,
    verificado corriendo el `require` real desde el build standalone ya compilado.
  - **Fix real #4**: mismo problema, un nivel más adentro — `@huggingface/transformers` y
    `kokoro-js` a su vez requieren `onnxruntime-node`, `onnxruntime-common` y `phonemizer`
    puertas adentro, y como el primer salto (código de la app → el paquete) ya estaba oculto
    del rastreador, nunca llegaba a ver esos tres tampoco. Los tres forzados explícitamente
    igual que los anteriores — esta vez rastreé a mano cada `require()` real dentro de los
    `.cjs` compilados de ambos paquetes (no solo el nivel superior) para no dejar ninguno más
    escondido, y confirmé cada uno presente en el build standalone antes de dar esto por
    cerrado.
  - **Fix real #5**: Kokoro descargaba bien pero el botón nunca pasaba a "instalado". Causa:
    `kokoro-js` trae su propia copia interna de `@huggingface/transformers` (distinta versión a
    la de nivel superior), y esa copia **ignora silenciosamente** tanto `env.cacheDir` como la
    opción `cache_dir` por-llamada — confirmado con una descarga real y limpia, sin caché previo,
    que los archivos igual cayeron en su ubicación fija interna sin importar qué configuración se
    le pasara. En vez de pelear con eso, ahora se resuelve dinámicamente esa ubicación real
    (`require.resolve` desde el punto de vista de `kokoro-js`) y se chequea ahí directamente —
    confirmado con `false` antes de descargar y `true` después, sobre una descarga real. Nota:
    el modelo de Kokoro queda dentro de la carpeta de instalación (no en la carpeta de datos como
    las voces Piper), así que no sobrevive una reinstalación/actualización y toca descargarlo de
    nuevo — límite real de esta versión de la librería, no algo que valga complicar más para un
    motor de respaldo gratuito.
  - **Fix real #6**: descargaba bien, se marcaba instalado bien, pero al escuchar/generar
    tiraba `Voice "ef_dora" not found`. Las voces en español (Dora/Alex/Santa) sí existen como
    archivos dentro del paquete de Kokoro, pero `kokoro-js` (1.2.1, la versión más nueva
    publicada) las valida contra su propia lista interna, que solo tiene voces en inglés — un
    hueco real de esta librería, no arreglable por configuración. Cambiadas a las 3 mejor
    calificadas que sí soporta (Heart mujer, Fenrir hombre — se descartó el español directamente:
    el español está excluido de la lista de voces válidas de esta librería, forzarlo requeriría
    reimplementar la fonetización a mano con calidad incierta; para español ya están las 5 voces
    de Piper y Sabina de Windows), verificado generando audio real con ambas.
  - **Fix crítico: Piper crasheaba la app entera** al escuchar cualquier voz (Play/preview) o
    generar audio con ella — mismo bug de "External buffers are not allowed" que ya habíamos
    arreglado para las descargas, pero en otro punto del código.
    - Primer intento (copiar el audio a un buffer normal antes de guardarlo) no alcanzó — el
      crash pasa DENTRO del código nativo al construir el resultado, antes de que cualquier
      copia en JS pudiera actuar, confirmado porque seguía crasheando igual con ese fix puesto.
    - Fix real: el motor tiene una opción explícita (`enableExternalBuffer`) que por defecto usa
      memoria "externa" de copia cero para el resultado — justo lo que Electron rechaza. Puesta
      en `false`, el motor entrega memoria normal desde el vamos, sin pisar la restricción.
      Verificado generando el mismo audio correctamente con la opción activada. **Confirmado
      andando en la app real** — las voces locales (Piper) ya funcionan de punta a punta:
      descargar, escuchar y generar audio, sin crashes.
    - Nueva voz en español: **Miro (España, alta calidad)**, sumada al catálogo de Piper.
- **Nuevo modo de proyecto: Variable**: para videos donde un solo tema (paisajes, fachadas,
  tomas panorámicas) necesita más de 8 segundos. Fragmentos de 10-25s agrupados según cuánto dé
  el guion para cada tema, en vez del corte fijo de 8s de VEO S. Es un modo totalmente aparte
  (rutas, pantallas y datos propios) — VEO S clásico no se tocó ni corre ningún riesgo. Si al
  exportar cargás un video más corto que el fragmento, ahora se loopea automáticamente para
  cubrir toda la narración (antes se hubiera cortado la narración al tamaño del clip).
- **Nuevo proveedor de transcripción (STT) 100% local y offline**: el Whisper local anterior
  (corría en el navegador/servidor con transformers.js) no era confiable. Se agregó una opción
  nueva en Configuración → APIs ("Local offline") que usa el mismo motor nativo de las voces
  locales (sherpa-onnx) con un modelo de reconocimiento de voz multilenguaje (incluye español),
  con timestamps reales por palabra — sin API key, sin internet, sin límite de uso. Requiere
  descargar el modelo una sola vez (~460MB) con un botón dedicado. El Whisper anterior y los
  demás proveedores (Gemini, ElevenLabs) siguen disponibles tal cual, esta es una opción más.
- **Demo de voces en el paso de audio**: ahora se puede escuchar una muestra de cualquier voz
  (Edge TTS, Piper, Kokoro, Windows) directo en el paso de generar audio del proyecto (clásico
  y VEO S), sin tener que ir a Configuración → Voces locales. ElevenLabs ya tenía esto.
- **Fix real #2 de "No se puede cerrar Framely Studio"**: seguía pasando incluso con el fix
  anterior — confirmamos con el Administrador de tareas que el proceso sigue vivo pese a los
  reintentos de `taskkill` (los propios de NSIS y los míos). Causa documentada: la app corriendo
  con permisos elevados no puede ser cerrada por un instalador sin elevar — Windows lo bloquea
  sin aviso claro. Ahora, si el intento normal falla, pide elevación una sola vez para terminar
  el proceso — instalaciones normales (sin ese problema) nunca ven ese permiso extra.

## 0.1.13

*(la 0.1.8 nunca se llegó a publicar — todo lo de abajo va junto en este release)*

- Pantalla de carga con animación (antes quedaba en blanco mientras arrancaba el servidor local).
- **Carpeta de datos elegible**: default movido a `Documentos\Framely Studio` (visible, ya no
  escondido en AppData) + selector en Mi perfil para cambiarla a cualquier ubicación (USB,
  Drive, etc.) — refuerza el fix de pérdida de datos de la 0.1.7.
- Mi perfil: se muestra "vencido hace X días" en vez de solo "Plan vencido".
- Voces locales (Piper/Kokoro): botón para escuchar una muestra antes de usarlas.
- Sonido de finalización (además de la campanita) cuando termina de generar guión, imágenes,
  audio, transcripción, miniaturas, prompts, o exportar video.
- Botones "Regenerar todos (imagen)" / "Regenerar todos (video)" con etiqueta clara en el paso
  de prompts — antes decían lo mismo en las dos pestañas.
- **Fix crítico**: al instalar una actualización (o correr el instalador con la app abierta),
  a veces tiraba "No se puede cerrar Framely Studio" y obligaba a desinstalar a mano. El proceso
  del servidor local no terminaba de cerrarse antes de que el instalador intentara sobrescribir
  archivos — ahora se espera correctamente.
- **Fix**: el preview de voces Piper podía quedar sirviendo un audio corrupto para siempre tras
  un error, incluso reinstalando la voz. Ahora un intento fallido se limpia y se reintenta.
- **Fix**: Kokoro fallaba con `ERR_DLOPEN_FAILED` (módulo `sharp` faltante) en la app instalada
  — problema de empaquetado, no aparecía en desarrollo.
- **Fix**: Kokoro fallaba con "Failed to initialize ONNX Runtime API" — había dos versiones
  distintas de `onnxruntime-node` instaladas (una anidada dentro de `kokoro-js`), unificadas a una sola.
- **Reemplazo del motor Piper**: el binario standalone de Piper (sin mantenimiento desde 2023)
  crasheaba con cualquier voz en algunas PCs (`STATUS_STACK_BUFFER_OVERRUN`), sin solución posible
  del lado de la app. Reemplazado por `sherpa-onnx-node` — mismas voces (Dave, Sharvard, Ald,
  Claude, Daniela), pero cargadas con un binding nativo de Node en vez de un `.exe` separado, sin
  ese riesgo de crash. De paso se sumaron voces en inglés (Amy, Lessac, Alan) y portugués (Faber,
  Edresson, Tugão).
- **Prompts más seguros para Google Flow/Veo y similares**: los generadores de prompts de imagen
  y video (guión visual, imágenes, VEO S) ahora incluyen una regla explícita para evitar violencia
  gráfica, sangre, contenido sexual, autolesión y personas públicas reales — describen tensión
  dramática (postura, expresión, encuadre) en vez del acto explícito, para reducir rechazos al
  generar el video en plataformas externas.
- **Rebranding**: nuevo ícono y logo de Framely Studio en el ejecutable/instalador, la ventana,
  la pantalla de carga, el sidebar, login, signup y la página pública — reemplaza el ícono
  genérico de Electron y el logo placeholder de "Film + texto".
- **Fade in/out de audio** en cada fragmento al exportar video (VEO S) — antes el corte entre
  clips importados entraba de golpe a volumen completo, ahora sube/baja suave (150ms).
- **Fix**: la voz local (sherpa-onnx) fallaba en la app instalada con "Could not find
  sherpa-onnx-node" — Next.js compilaba mal la carga del módulo nativo (le pegaba un hash al
  nombre). Arreglado forzando una carga de Node directa que Next no puede tocar.
- Mensajes de error de descarga de voces (Kokoro/Piper) ahora muestran la causa real (DNS,
  certificado, timeout) en vez de un genérico "network error" sin detalle.
- **Fix**: cargar videos en VEO S exigía que coincidiera la cantidad exacta con los fragmentos —
  si faltaba uno bloqueaba todo. Ahora empareja por el número real del archivo (no por posición,
  que además desordenaba todo lo que seguía a un hueco), sube lo que hay, y avisa qué falta. Los
  fragmentos sin video se pueden completar después con otro video o con una imagen fija.
- **Nuevo motor de voz: Windows (SAPI)** — usa las voces que ya trae el propio Windows, sin
  descargas, sin binario propio, sin depender de ningún servidor externo. Aparece en
  Configuración → Voces locales y como opción en el paso de audio (clásico y VEO S). De paso
  probé Edge TTS en vivo para evaluarlo como alternativa: está roto ahora mismo (403 — Microsoft
  invalidó el token que usa esa integración no oficial), no se tocó nada ahí.
- Botón "Agregar más idiomas" en Voces locales → Windows: abre directo la pantalla de
  Configuración de Windows para instalar más paquetes de voz (no se puede instalar de forma
  silenciosa/automática, Windows exige confirmación del usuario ahí).
- **Fix real de "No se puede cerrar Framely Studio"**: el fix anterior (esperar a que el server
  local cerrara bien) solo cubría el botón "Reiniciar ahora" dentro de la app — correr el
  instalador manualmente (o cualquier otro camino) nunca pasaba por ese código, porque NSIS no le
  avisa a la app que se cierre, solo revisa si el proceso sigue vivo. Ahora el instalador mismo
  fuerza el cierre de Framely Studio al arrancar (`build/installer.nsh`), sin preguntar, sin
  importar cómo se haya lanzado la instalación.
- **Fix**: en el editor VEO S, subir el video de un fragmento que antes estaba vacío no
  actualizaba la vista previa — el reproductor solo recordaba "qué número de fragmento" tenía
  cargado, no si el video de ese número había cambiado, así que ignoraba el nuevo archivo hasta
  navegar a otro paso y volver (que fuerza una recarga completa). Ahora también compara el video
  real cargado, no solo el número.
- **Fix**: cargar una imagen (en vez de video) para un fragmento mostraba negro en la vista
  previa del editor — un `<video>` no puede reproducir un jpg/png. Ahora ese caso se muestra con
  un `<img>` en su lugar; el export a video final ya andaba bien, era solo la vista previa.
- **Reusar personajes/locaciones/props guardados**: al crear un proyecto, si tenés algo guardado
  en "Mis Personajes", ahora pregunta si querés mantenerlos. Si decís que sí, cuando el guion
  necesite un personaje/locación/prop que coincida con uno guardado, se reusa tal cual (mismo
  nombre y descripción, más @tag e imagen de referencia para personajes) — solo en los **prompts
  de imagen**, en vez de que la IA invente uno nuevo cada vez. Los prompts de video (instrucciones
  de movimiento sobre la imagen ya generada, no una escena nueva) nunca llevan @tag. Si decís que
  no, sigue como siempre — se crean nuevos para ese proyecto.
