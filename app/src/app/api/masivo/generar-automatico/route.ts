import { readConfig, readProject, writeProject, readLote, writeLote, readEstilosVisuales, readPromptsNarrador, readAssets, reconcileLibraryAssets } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { generateScript, reescribirGuionVeoS, getTextGen, splitGuionIntoFragmentosVeoS, splitGuionDrama } from '@/lib/gemini'
import { getEstilo } from '@/lib/estilos'
import { buildLibraryReuseBlock } from '@/lib/assets'
import { ESTILOS_BUILTIN } from '@/lib/prompts-narrador'
import { sendPromptsToVeo, isVeoAutomationAvailable } from '@/lib/veo-automation'
import { synthesizeIdeaAudio, generateIdeaPrompts } from '@/lib/masivo-pipeline'
import { logCost, calcTextCost } from '@/lib/costs'
import type { Proyecto, VeoSFragment, LoteIdea, Lote } from '@/types'
import { randomUUID } from 'crypto'
import path from 'path'
import fs from 'fs'

// Tags WHICH of two parallel tasks (audio vs prompts) actually failed — needed because once
// they run concurrently, a single `faseActual` variable set before each `await` no longer
// reflects reality (both are in flight at once). Thrown from the .catch() wrapping each task
// below, unwrapped in procesarIdea's outer catch to set item.errorFase correctly.
class FaseError extends Error {
  fase: NonNullable<LoteIdea['errorFase']>
  constructor(fase: NonNullable<LoteIdea['errorFase']>, cause: unknown) {
    super(String(cause))
    this.fase = fase
  }
}

// The big unattended pipeline for Modo Masivo — for every idea in the lote (up to CONCURRENCY
// at once): create the project, generate its guion, fragment it into 8s planos, generate every
// plano's prompt. Only once EVERY idea has its prompts ready does it compute the global clip
// numbering (real fragment counts, not the target estimate) and send the whole combined,
// numbered prompt list to the Veo-automation program in one shot. Streams ndjson progress so
// the UI can show what's happening and refresh each idea's own status live.
//
// Audio synthesis and prompt generation themselves live in lib/masivo-pipeline.ts — shared with
// the standalone "Reintentar audio" / "Reintentar" endpoints, which re-run just one of these
// steps for a single idea instead of the whole pipeline.
const CONCURRENCY = 5

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const { loteId } = await req.json()

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: object) => controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'))
      // Cooperative cancel — the client aborts the fetch (Cancel button), which fires this.
      // In-flight ideas (already mid-API-call) are allowed to finish and save normally; only
      // ideas that haven't started yet are skipped. Nothing gets left half-written.
      let cancelled = false
      req.signal.addEventListener('abort', () => { cancelled = true })

      try {
        const loteRaw = readLote(user.id, loteId)
        if (!loteRaw) { send({ type: 'error', error: 'Lote no encontrado' }); controller.close(); return }
        // Re-typed as non-null explicitly — TS doesn't carry the narrowing from the check above
        // into the nested closures (procesarIdea/worker) declared further down.
        const lote: Lote = loteRaw
        const userId: string = user.id

        // Plain-text log file next to videos/audios/export — visible without opening DevTools or
        // a terminal (this runs inside Electron's standalone Next server, whose stdout isn't
        // normally shown to the user). One line per real decision/action, timestamped, so a "the
        // audio program never got anything" report can be checked against what Framely actually
        // tried, instead of guessing blind.
        const logFile = path.join(path.dirname(lote.videosDir), 'log.txt')
        function log(msg: string) {
          const line = `[${new Date().toISOString()}] ${msg}\n`
          try { fs.appendFileSync(logFile, line) } catch { /* best-effort */ }
          console.log(`[masivo:${lote.id}] ${msg}`)
        }
        log(`Lote "${lote.nombre}" iniciado. modo=${lote.modo} ttsProvider=${lote.ttsProvider ?? '(sin definir)'} voiceId=${lote.voiceId || '(vacío — usa el default del programa/motor)'} videosDir=${lote.videosDir}`)

        const config = await readConfig(userId)
        const tg = getTextGen(config)
        if (!tg.apiKey) { send({ type: 'error', error: `No ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} API key` }); controller.close(); return }

        const isDrama = lote.modo === 'dialogo'
        // Drama has no separate audio step (Veo bakes the voice in) — narración needs a voice.
        // ElevenLabs has no "current default" concept, so a real voiceId is required. "Tu
        // programa" (externo) can already have its own default engine+voice picked in its own
        // UI — an empty voiceId there just means "use whatever it's already set to".
        if (!isDrama && lote.ttsProvider === 'elevenlabs' && !lote.voiceId) {
          send({ type: 'error', error: 'Este lote no tiene una voz de ElevenLabs asignada — no se puede generar audio' })
          controller.close()
          return
        }
        if (!isDrama && lote.ttsProvider === 'elevenlabs' && !config.elevenLabsApiKey) {
          send({ type: 'error', error: 'No hay API key de ElevenLabs configurada' })
          controller.close()
          return
        }

        const estilo = getEstilo(lote.estiloVisual ?? 'realista', readEstilosVisuales(userId))
        // Personaje pool: only meaningful for Diálogos/Drama with a photoreal estilo (there's no
        // point handing real character-bank photos to a cartoon/anime/stickman style that
        // reinvents everyone anyway) — see EstiloVisual.esRealista. Computed ONCE for the whole
        // lote since the picked pool is the same across every idea; buildLibraryReuseBlock embeds
        // each selected asset's full prompt so the writer can reuse whichever ones (none, one, or
        // several) fit THIS particular idea, instead of one character locked for the whole batch.
        const personajesSeleccionados = isDrama && estilo.esRealista && lote.personajeAssetIds?.length
          ? readAssets(userId).filter(a => a.tipo === 'personaje' && lote.personajeAssetIds!.includes(a.id))
          : []
        const libraryReuseBlock = personajesSeleccionados.length ? buildLibraryReuseBlock(personajesSeleccionados) : ''
        // Same "Estilo Narrador" picker a regular VEO S project's guion step offers (built-in
        // presets + the user's own saved prompts) — Masivo just never exposed it before, always
        // falling through to the plain default template regardless of what the user might have
        // wanted the tone/voice to be. Drama ignores this entirely (always a real screenplay).
        const estiloGuionPrompt = !isDrama && lote.estiloNarradorId
          ? ESTILOS_BUILTIN.find(e => e.id === lote.estiloNarradorId)?.prompt
            ?? readPromptsNarrador(userId).find(p => p.id === lote.estiloNarradorId)?.prompt
          : undefined
        const total = lote.ideas.length
        lote.status = 'generando'
        writeLote(userId, lote)

        async function procesarIdea(item: LoteIdea, posicion: number) {
          send({ type: 'progress', idea: posicion, total, status: 'creando proyecto' })
          // Tracks which phase is running so a failure can be tagged with WHERE it happened —
          // lets the UI offer "Reintentar audio" vs a full redo instead of always starting over.
          const faseActual: NonNullable<LoteIdea['errorFase']> = 'guion'
          try {
            const now = new Date().toISOString()
            const project: Proyecto = {
              id: randomUUID(),
              nombre: item.titulo,
              idea: item.idea,
              duracionSegundos: lote.duracionSegundos,
              idioma: lote.idioma,
              aspectRatio: lote.aspectRatio,
              modo: isDrama ? 'drama' : 'veoS',
              loteId: lote.id,
              ...(lote.estiloVisual ? { estiloVisual: lote.estiloVisual } : {}),
              status: 'paso1',
              creadoEn: now,
              actualizadoEn: now,
            }
            writeProject(userId, project)
            item.proyectoId = project.id

            // 1) Guion
            // Narración targets a word count sized to how many words actually fit per 8s
            // fragment downstream (13 words/fragment cap) instead of the default 140wpm
            // estimate — otherwise the guion is the right LENGTH read aloud but re-chunks into
            // far more (shorter) fragments than the requested plano count implies. Also drops
            // the hardcoded first-person/confessional tone — Masivo's ideas are open-ended
            // (informational, third-person, whatever fits), not always a personal confession.
            send({ type: 'progress', idea: posicion, total, status: 'generando guion' })
            const targetWordsNarracion = Math.round((lote.duracionSegundos / 8) * 13)
            const { paso1, usage: scriptUsage } = await generateScript(
              tg, item.idea, lote.duracionSegundos, lote.idioma, estiloGuionPrompt, libraryReuseBlock,
              isDrama
                ? { formato: 'guion' }
                : { targetWords: targetWordsNarracion, registro: 'neutral' }
            )
            logCost(userId, project.id, {
              type: 'text', description: 'Modo Masivo: guion + metadatos', model: tg.model,
              inputTokens: scriptUsage.inputTokens, outputTokens: scriptUsage.outputTokens,
              costUSD: calcTextCost(tg.model, scriptUsage.inputTokens, scriptUsage.outputTokens),
            })

            // Reconciles whatever the writer decided to reuse (it was told to, via
            // libraryReuseBlock) against the SELECTED pool only — never the user's whole library,
            // so an idea can only end up with characters the user actually picked for this lote.
            const reconciled = personajesSeleccionados.length
              ? reconcileLibraryAssets(userId, project.id, paso1, personajesSeleccionados)
              : paso1

            // Word-count enforcement (see generateScript's opts.targetWords) already ran inside
            // generateScript above — the guion here is already capped before re-punctuation.
            if (!isDrama && reconciled.guion?.trim()) {
              const rw = await reescribirGuionVeoS(tg, reconciled.guion, lote.idioma)
              reconciled.guion = rw.guion
              logCost(userId, project.id, {
                type: 'text', description: 'Modo Masivo: re-puntuar guión (frases ≤13 palabras)', model: tg.model,
                inputTokens: rw.usage.inputTokens, outputTokens: rw.usage.outputTokens,
                costUSD: calcTextCost(tg.model, rw.usage.inputTokens, rw.usage.outputTokens),
              })
            }

            reconciled.guionAprobado = true
            project.paso1 = reconciled
            writeProject(userId, project)

            // 2) Fragmentar
            send({ type: 'progress', idea: posicion, total, status: 'dividiendo en planos' })
            let fragmentos: VeoSFragment[]
            if (isDrama) {
              const beats = splitGuionDrama(reconciled.guion)
              if (!beats.length) throw new Error('No se pudo dividir el guion en escenas/acción/diálogo')
              fragmentos = beats.map(b => ({
                index: b.index, linea: b.linea, inicioSeg: (b.index - 1) * 8, finSeg: b.index * 8,
                duracion: b.duracion, wordCount: b.wordCount, audioGenerado: true, videoImportado: false,
                muted: false, escena: b.escena, tipoBeat: b.tipoBeat, personajeHabla: b.personajeHabla,
              }))
              project.drama = { fragmentos, totalFragmentos: fragmentos.length, promptsGenerados: false }
            } else {
              const raw = splitGuionIntoFragmentosVeoS(reconciled.guion, 8, 3, 13)
              if (!raw.length) throw new Error('No se pudo dividir el guion en planos de 8s')
              fragmentos = raw.map(f => ({
                index: f.index, linea: f.linea, inicioSeg: f.inicioSeg, finSeg: f.finSeg,
                duracion: f.duracion, wordCount: f.wordCount, audioGenerado: false, videoImportado: false,
              }))
              project.veoS = { fragmentos, totalFragmentos: fragmentos.length, promptsGenerados: false }
            }
            writeProject(userId, project)
            item.estado = 'proyecto_creado'
            writeLote(userId, lote)

            // 2.5) Audio de narración — drama no llega acá (Veo ya graba la voz en el clip).
            // Sin este paso cada fragmento se quedaba con audioGenerado en true pero sin archivo
            // real (mentira heredada del split), y la exportación reventaba mucho más tarde con
            // un "path must be of type string" al intentar abrir un nombreArchivoAudio undefined.
            // Audio y prompts corren en paralelo: los prompts no necesitan el audio terminado
            // (solo leen fragmentos[].linea/personajes/locaciones/contexto, ya listos desde la
            // fragmentación). FaseError etiqueta cuál de las dos tareas falló ya que faseActual
            // por sí sola no alcanza a distinguirlas corriendo al mismo tiempo.
            if (!isDrama) {
              send({ type: 'progress', idea: posicion, total, status: 'generando audio y prompts' })
              await Promise.all([
                synthesizeIdeaAudio(userId, lote, project, fragmentos, config, log, () => cancelled)
                  .catch(e => { throw new FaseError('audio', e) }),
                generateIdeaPrompts(userId, tg, isDrama, lote, project, fragmentos, reconciled, estilo)
                  .catch(e => { throw new FaseError('prompts', e) }),
              ])
            } else {
              send({ type: 'progress', idea: posicion, total, status: 'generando prompts' })
              await generateIdeaPrompts(userId, tg, isDrama, lote, project, fragmentos, reconciled, estilo)
                .catch(e => { throw new FaseError('prompts', e) })
            }

            item.estado = 'prompts_listos'
            item.errorFase = undefined
            writeLote(userId, lote)
          } catch (e) {
            const fase = e instanceof FaseError ? e.fase : faseActual
            const mensaje = e instanceof FaseError ? e.message : String(e)
            item.estado = 'error'
            item.error = mensaje
            item.errorFase = fase
            writeLote(userId, lote)
            log(`Idea ${posicion} ("${item.titulo}"): ERROR en fase "${fase}" — ${mensaje}`)
            send({ type: 'idea_error', idea: posicion, error: mensaje })
          }
        }

        // Concurrency pool — CONCURRENCY workers each pull the next pending idea off the queue
        // until it's empty (or cancelled), instead of waiting for a whole batch of 5 to finish
        // before starting the next 5 (that would waste time on the slowest one each round).
        const cola = lote.ideas.map((item, idx) => ({ item, posicion: idx + 1 })).filter(x => x.item.estado === 'pendiente')
        let cursorCola = 0
        async function worker() {
          while (!cancelled) {
            const next = cola[cursorCola++]
            if (!next) return
            await procesarIdea(next.item, next.posicion)
          }
        }
        await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

        if (cancelled) {
          send({ type: 'cancelled', lote })
          controller.close()
          return
        }

        // Global numbering — only real, already-generated fragment counts, assigned once every
        // idea that succeeded has its prompts ready. Ideas that errored out are skipped (no clip
        // range), so a bad idea never breaks the numbering for the rest of the batch.
        send({ type: 'progress', idea: total, total, status: 'armando lista de prompts para Veo' })
        // Starts after whatever's already numbered (not always 1) — matters when this run is a
        // partial retry (one idea reset to 'pendiente' via "Reintentar", the rest already
        // 'enviado'/'exportado' from before): the new block must continue the clip numbering
        // instead of colliding with 1.mp4, 2.mp4... that Veo may have already rendered.
        let cursor = Math.max(0, ...lote.ideas.map(i => i.endIndex ?? 0)) + 1
        const blocks: string[] = []
        for (const item of lote.ideas) {
          if (item.estado !== 'prompts_listos' || !item.proyectoId) continue
          const project = readProject(userId, item.proyectoId)
          const veosData = isDrama ? project?.drama : project?.veoS
          const fragmentos = veosData?.fragmentos ?? []
          if (!fragmentos.length) continue
          item.startIndex = cursor
          for (const frag of fragmentos.sort((a, b) => a.index - b.index)) {
            // Masivo automático produce videos terminados, no imágenes de referencia sueltas — no
            // hay paso intermedio de generar la imagen en Framely, así que siempre se manda el
            // videoPrompt (la animación de 8s), nunca el imagenPrompt (solo el frame quieto).
            const text = frag.videoPrompt ?? frag.imagenPrompt
            blocks.push(`${cursor}. ${(text ?? '').replace(/\s*\n+\s*/g, ' ').trim()}`)
            cursor++
          }
          item.endIndex = cursor - 1
          item.estado = 'enviado'
        }
        writeLote(userId, lote)

        if (!blocks.length) {
          send({ type: 'error', error: 'Ninguna idea llegó a generar prompts — revisá los errores de cada una' })
          controller.close()
          return
        }

        // Same wait-instead-of-fail treatment as the voice program above — if the Veo controller
        // isn't open yet, park here and keep checking every 5s instead of losing the whole batch
        // (every idea already generated its prompts; erroring out here would waste all of it).
        while (!(await isVeoAutomationAvailable())) {
          if (cancelled) { send({ type: 'cancelled', lote }); controller.close(); return }
          send({ type: 'progress', idea: total, total, status: 'esperando el controlador de Veo Studio (no encontrado) — abrilo para continuar' })
          await new Promise(r => setTimeout(r, 5000))
        }
        send({ type: 'progress', idea: total, total, status: 'enviando a Veo' })
        // `carpeta` tells the controller to point Veo Studio's own output folder at this lote's
        // dedicated videos/ subfolder BEFORE pasting prompts — first thing it does, per the
        // controller's own contract, so every clip it renders lands where the watcher expects it.
        const veoEndpoint = isDrama ? 'generar/character' : 'generar'
        log(`Enviando a Veo — POST http://127.0.0.1:4878/${veoEndpoint}, carpeta=${lote.videosDir}, ${blocks.length} prompt(s)`)
        await sendPromptsToVeo(blocks.join('\n\n'), { carpeta: lote.videosDir, endpoint: veoEndpoint })
        log(`Veo respondió OK`)

        lote.status = 'enviado_veo'
        writeLote(userId, lote)
        send({ type: 'done', lote })
      } catch (e) {
        console.error(`[masivo:${loteId}] ERROR general — ${String(e)}`)
        send({ type: 'error', error: String(e) })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } })
}
