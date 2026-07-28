import { NextResponse } from 'next/server'
import { writeLote } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import type { Lote, LoteIdea } from '@/types'
import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const body = await req.json()
    const { nombre, modo, duracionSegundos, estiloVisual, personajeAssetIds, estiloNarradorId, idioma, aspectRatio, folderPath, ideas, voiceId, nombreVoz, ttsProvider } = body
    if (!folderPath?.trim()) return NextResponse.json({ error: 'Falta la carpeta donde Veo guarda los clips' }, { status: 400 })
    if (!Array.isArray(ideas) || !ideas.length) return NextResponse.json({ error: 'No hay ideas para armar el lote' }, { status: 400 })
    // Drama has no separate audio step (Veo bakes the voice performance in) — only narración
    // needs a voice, since generar-automatico synthesizes every fragment's line. ElevenLabs has
    // no concept of "the current default voice" — a real voice_id is required. The external
    // "Tu programa" bridge is different: it can already have its own default engine+voice picked
    // in its own UI, so an empty voiceId there just means "use whatever it's already set to".
    if (modo === 'narracion' && (ttsProvider ?? 'elevenlabs') === 'elevenlabs' && !voiceId) {
      return NextResponse.json({ error: 'Elegí una voz de ElevenLabs (o cambiá a "Tu programa" para usar su voz por defecto)' }, { status: 400 })
    }

    // Each lote gets its own isolated subfolder inside whatever base folder the user picked —
    // running a second bulk into the SAME base folder used to number-collide/overwrite the first
    // one's clips (both starting at 1.mp4). "videos" is where Veo Studio's controller is told to
    // drop clips (see generar-automatico); "audios" is reserved for a future companion voice
    // program that drops files instead of Framely synthesizing them in-process like it does now.
    const id = randomUUID()
    const loteDir = path.join(folderPath, `lote-${id}`)
    const videosDir = path.join(loteDir, 'videos')
    fs.mkdirSync(videosDir, { recursive: true })
    fs.mkdirSync(path.join(loteDir, 'audios'), { recursive: true })

    const now = new Date().toISOString()
    const lote: Lote = {
      id,
      nombre: nombre || `Lote ${new Date().toLocaleDateString()}`,
      modo, duracionSegundos, idioma, aspectRatio, folderPath, videosDir,
      ...(estiloVisual ? { estiloVisual } : {}),
      ...(Array.isArray(personajeAssetIds) && personajeAssetIds.length ? { personajeAssetIds } : {}),
      ...(estiloNarradorId ? { estiloNarradorId } : {}),
      ...(modo === 'narracion' ? { ttsProvider: ttsProvider ?? 'elevenlabs', ...(voiceId ? { voiceId, nombreVoz } : {}) } : {}),
      ideas: ideas.map((i: { titulo: string; idea: string }): LoteIdea => ({
        id: randomUUID(), titulo: i.titulo, idea: i.idea, estado: 'pendiente',
      })),
      creadoEn: now,
      actualizadoEn: now,
      status: 'ideas',
    }
    writeLote(user.id, lote)
    return NextResponse.json(lote)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
