import { NextResponse } from 'next/server'
import { readLote, writeLote } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { procesarIdeaExport } from '@/lib/masivo-export'
import fs from 'fs'
import path from 'path'

function extractLeadingNumber(filename: string): number | null {
  const match = filename.match(/(\d+)/)
  return match ? parseInt(match[1], 10) : null
}

// Watcher tick — runs while Framely stays open (client polls this every ~60s, since each clip
// takes Veo ~15-25s to render — checking any more often was mostly wasted round-trips). Read-only
// scan of the folder + import/export whatever idea just became fully ready. Never touches ideas
// that aren't in 'enviado' state yet, and never re-processes ones already 'exportado'.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { loteId } = await req.json()
    const lote = readLote(user.id, loteId)
    if (!lote) return NextResponse.json({ error: 'Lote no encontrado' }, { status: 404 })
    if (!fs.existsSync(lote.videosDir)) return NextResponse.json({ error: `No se encontró la carpeta: ${lote.videosDir}` }, { status: 400 })

    const cookie = req.headers.get('cookie') ?? ''
    const origin = new URL(req.url).origin

    // Map every clip number currently sitting in the folder to its filename — first match wins
    // if somehow duplicated.
    const filesByNumber = new Map<number, string>()
    for (const f of fs.readdirSync(lote.videosDir)) {
      const full = path.join(lote.videosDir, f)
      if (!fs.statSync(full).isFile()) continue
      const n = extractLeadingNumber(f)
      if (n !== null && !filesByNumber.has(n)) filesByNumber.set(n, f)
    }

    // Sibling of videos/ (both live under <folderPath>/lote-<id>/) — one lote, one export folder,
    // never mixed with another bulk's finished videos even if they share the same base folderPath.
    const exportDir = path.join(path.dirname(lote.videosDir), 'export')
    if (!fs.existsSync(exportDir)) fs.mkdirSync(exportDir, { recursive: true })

    for (const item of lote.ideas) {
      if (item.estado !== 'enviado' || item.procesando || !item.proyectoId || item.startIndex === undefined || item.endIndex === undefined) continue

      const range: number[] = []
      for (let n = item.startIndex; n <= item.endIndex; n++) range.push(n)
      const allReady = range.every(n => filesByNumber.has(n))
      if (!allReady) continue

      try {
        await procesarIdeaExport(user.id, lote, item, filesByNumber, exportDir, origin, cookie)
      } catch { /* procesarIdeaExport already recorded item.estado/error/errorFase */ }
    }

    if (lote.ideas.every(i => i.estado === 'exportado' || i.estado === 'error')) {
      lote.status = 'completado'
      writeLote(user.id, lote)
    }

    return NextResponse.json(lote)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
