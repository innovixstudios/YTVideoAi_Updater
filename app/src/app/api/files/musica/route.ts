import { NextResponse } from 'next/server'
import { getMusicaDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

const MIME: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg' }

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    const filename = url.searchParams.get('filename')
    if (!proyectoId || !filename) return NextResponse.json({ error: 'Missing params' }, { status: 400 })

    const filepath = path.join(getMusicaDir(user.id, proyectoId), path.basename(filename))
    if (!fs.existsSync(filepath)) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const ext = filename.split('.').pop()?.toLowerCase() ?? 'mp3'
    const buffer = fs.readFileSync(filepath)
    return new NextResponse(new Uint8Array(buffer), {
      headers: { 'Content-Type': MIME[ext] ?? 'audio/mpeg', 'Cache-Control': 'public, max-age=3600' },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
