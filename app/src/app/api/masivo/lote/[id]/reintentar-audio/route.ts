import { NextResponse } from 'next/server'
import { readLote, writeLote, readProject, readConfig, readEstilosVisuales } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { getTextGen } from '@/lib/gemini'
import { getEstilo } from '@/lib/estilos'
import { synthesizeIdeaAudio, generateIdeaPrompts } from '@/lib/masivo-pipeline'
import path from 'path'
import fs from 'fs'

// Resumes an idea from the audio step onward — WITHOUT redoing guion/fragmentar, since the
// project and its fragmentos already exist from the failed run. Skips audio entirely if it
// already succeeded (item errored later, at prompts) — only regenerates what's actually missing.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { itemId } = await req.json()
  const item = lote.ideas.find(i => i.id === itemId)
  if (!item) return NextResponse.json({ error: 'Idea no encontrada en este lote' }, { status: 404 })
  if (!item.proyectoId) return NextResponse.json({ error: 'Esta idea no llegó a crear un proyecto — usá "Reintentar" (completo) en su lugar' }, { status: 400 })

  const isDrama = lote.modo === 'dialogo'
  if (isDrama) return NextResponse.json({ error: 'Drama no tiene paso de audio propio' }, { status: 400 })

  const project = readProject(user.id, item.proyectoId)
  const fragmentos = project?.veoS?.fragmentos
  if (!project || !fragmentos?.length) {
    return NextResponse.json({ error: 'El proyecto no tiene planos todavía — usá "Reintentar" (completo) en su lugar' }, { status: 400 })
  }
  if (!project.paso1) {
    return NextResponse.json({ error: 'Falta el guion del proyecto — usá "Reintentar" (completo) en su lugar' }, { status: 400 })
  }

  const logFile = path.join(path.dirname(lote.videosDir), 'log.txt')
  const log = (msg: string) => { try { fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${msg}\n`) } catch {} }

  try {
    if (!fragmentos.every(f => f.audioGenerado)) {
      const config = await readConfig(user.id)
      if (lote.ttsProvider === 'elevenlabs' && !config.elevenLabsApiKey) {
        return NextResponse.json({ error: 'No hay API key de ElevenLabs configurada' }, { status: 400 })
      }
      await synthesizeIdeaAudio(user.id, lote, project, fragmentos, config, log)
    }
    if (!project.veoS!.promptsGenerados) {
      const config = await readConfig(user.id)
      const tg = getTextGen(config)
      const estilo = getEstilo(lote.estiloVisual ?? 'realista', readEstilosVisuales(user.id))
      await generateIdeaPrompts(user.id, tg, false, lote, project, fragmentos, project.paso1, estilo)
    }
    item.estado = 'prompts_listos'
    item.error = undefined
    item.errorFase = undefined
    writeLote(user.id, lote)
    return NextResponse.json(lote)
  } catch (e) {
    item.error = String(e)
    item.errorFase = fragmentos.every(f => f.audioGenerado) ? 'prompts' : 'audio'
    writeLote(user.id, lote)
    log(`Idea "${item.titulo}": reintento de audio/prompts falló — ${String(e)}`)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
