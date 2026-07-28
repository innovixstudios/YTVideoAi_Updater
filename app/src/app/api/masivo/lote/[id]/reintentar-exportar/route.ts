import { NextResponse } from 'next/server'
import { readLote } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { procesarIdeaExport } from '@/lib/masivo-export'
import fs from 'fs'
import path from 'path'

function extractLeadingNumber(filename: string): number | null {
  const match = filename.match(/(\d+)/)
  return match ? parseInt(match[1], 10) : null
}

// On-demand retry of just the import+export step for one idea — instead of waiting up to 60s
// for the next watcher tick, or re-running the whole pipeline. Useful when the clips are already
// sitting in the folder but the export itself failed (missing/corrupt file, ffmpeg error, etc).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!fs.existsSync(lote.videosDir)) return NextResponse.json({ error: `No se encontró la carpeta: ${lote.videosDir}` }, { status: 400 })

  const { itemId } = await req.json()
  const item = lote.ideas.find(i => i.id === itemId)
  if (!item) return NextResponse.json({ error: 'Idea no encontrada en este lote' }, { status: 404 })
  if (!item.proyectoId || item.startIndex === undefined || item.endIndex === undefined) {
    return NextResponse.json({ error: 'Esta idea todavía no tiene planos numerados enviados a Veo' }, { status: 400 })
  }

  const filesByNumber = new Map<number, string>()
  for (const f of fs.readdirSync(lote.videosDir)) {
    const full = path.join(lote.videosDir, f)
    if (!fs.statSync(full).isFile()) continue
    const n = extractLeadingNumber(f)
    if (n !== null && !filesByNumber.has(n)) filesByNumber.set(n, f)
  }
  const missing: number[] = []
  for (let n = item.startIndex; n <= item.endIndex; n++) if (!filesByNumber.has(n)) missing.push(n)
  if (missing.length) {
    return NextResponse.json({ error: `Todavía faltan clip(s) en la carpeta: #${missing.join(', #')}` }, { status: 400 })
  }

  const exportDir = path.join(path.dirname(lote.videosDir), 'export')
  if (!fs.existsSync(exportDir)) fs.mkdirSync(exportDir, { recursive: true })

  const cookie = req.headers.get('cookie') ?? ''
  const origin = new URL(req.url).origin
  try {
    await procesarIdeaExport(user.id, lote, item, filesByNumber, exportDir, origin, cookie)
    return NextResponse.json(lote)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
