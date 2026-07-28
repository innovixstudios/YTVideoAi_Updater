import { NextResponse } from 'next/server'
import { readLote } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import fs from 'fs'
import path from 'path'

// Serves the plain-text log generar-automatico writes next to videos/audios/export — lets the
// UI show "what did Framely actually do" without the user needing to find the file themselves
// or open a terminal (this runs inside Electron's standalone Next server, console isn't visible).
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser()
  if (error) return error
  const { id } = await params
  const lote = readLote(user.id, id)
  if (!lote) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const logFile = path.join(path.dirname(lote.videosDir), 'log.txt')
  if (!fs.existsSync(logFile)) return new NextResponse('', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

  const text = fs.readFileSync(logFile, 'utf-8')
  return new NextResponse(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
}
