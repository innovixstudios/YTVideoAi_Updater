import { NextResponse } from 'next/server'
import { readLote, writeLote, readProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { sendPromptsToVeo, isVeoAutomationAvailable } from '@/lib/veo-automation'
import path from 'path'
import fs from 'fs'

// Recomputes the combined prompt list and sends it to the Veo controller — for when the first
// send never actually reached the controller (closed, crashed, the app got restarted mid-run,
// whatever), without redoing any AI generation. Covers TWO cases:
//  - ideas already 'enviado'/'exportado' (already numbered) — reuses their existing range as-is.
//  - ideas stuck at 'prompts_listos' that never made it into a numbered batch at all (e.g. the
//    run got interrupted before reaching that step) — numbers them fresh, continuing after
//    whatever's already numbered, then marks them 'enviado' too.
// A single attempt, not the wait-and-retry loop generar-automatico uses during an unattended run
// — this is a manual button click, so it should answer right away either way.
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const isDrama = lote.modo === 'dialogo'
  let cursor = Math.max(0, ...lote.ideas.map(i => i.endIndex ?? 0)) + 1
  const blocks: string[] = []
  for (const item of lote.ideas) {
    const yaNumerada = ['enviado', 'exportado'].includes(item.estado)
    if ((!yaNumerada && item.estado !== 'prompts_listos') || !item.proyectoId) continue
    const project = readProject(user.id, item.proyectoId)
    const veosData = isDrama ? project?.drama : project?.veoS
    const fragmentos = [...(veosData?.fragmentos ?? [])].sort((a, b) => a.index - b.index)
    if (!fragmentos.length) continue

    if (!yaNumerada) {
      item.startIndex = cursor
      item.endIndex = cursor + fragmentos.length - 1
      item.estado = 'enviado'
      cursor += fragmentos.length
    }
    fragmentos.forEach((frag, i) => {
      // Masivo produce videos terminados, no imágenes sueltas — siempre videoPrompt.
      const text = frag.videoPrompt ?? frag.imagenPrompt
      blocks.push(`${item.startIndex! + i}. ${(text ?? '').replace(/\s*\n+\s*/g, ' ').trim()}`)
    })
  }
  if (!blocks.length) return NextResponse.json({ error: 'No hay ideas listas para reenviar' }, { status: 400 })

  if (!(await isVeoAutomationAvailable())) {
    return NextResponse.json({ error: 'No se detecta el controlador de Veo Studio corriendo — abrilo y probá de nuevo' }, { status: 503 })
  }

  const logFile = path.join(path.dirname(lote.videosDir), 'log.txt')
  const log = (msg: string) => { try { fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${msg}\n`) } catch {} }
  const endpoint = isDrama ? 'generar/character' : 'generar'
  log(`Reenvío manual a Veo — POST http://127.0.0.1:4878/${endpoint}, carpeta=${lote.videosDir}, ${blocks.length} prompt(s)`)
  try {
    await sendPromptsToVeo(blocks.join('\n\n'), { carpeta: lote.videosDir, endpoint })
  } catch (e) {
    log(`Reenvío manual: ERROR — ${String(e)}`)
    return NextResponse.json({ error: String(e) }, { status: 502 })
  }
  log(`Reenvío manual: Veo respondió OK`)
  // Only persist the fresh numbering/estado now that the send actually succeeded — doing it
  // before the attempt would mark ideas 'enviado' even if the controller never got them.
  // lote.status must become 'enviado_veo' too — the frontend's 60s clip-watcher poll only runs
  // while status is exactly that, so without this it silently never started checking the folder
  // even though the ideas themselves were correctly marked 'enviado'.
  if (lote.status !== 'completado') lote.status = 'enviado_veo'
  writeLote(user.id, lote)
  return NextResponse.json(lote)
}
