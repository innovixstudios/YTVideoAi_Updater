import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readRecursoBuffer } from '@/lib/storage'

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/x-m4v',
}

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    const filename = url.searchParams.get('filename')
    if (!proyectoId || !filename) return NextResponse.json({ error: 'Missing params' }, { status: 400 })
    const buffer = readRecursoBuffer(user.id, proyectoId, filename)
    if (!buffer) return NextResponse.json({ error: 'File not found' }, { status: 404 })
    const ext = filename.split('.').pop()?.toLowerCase() ?? 'png'
    return new NextResponse(new Uint8Array(buffer), {
      headers: { 'Content-Type': MIME[ext] ?? 'image/png', 'Cache-Control': 'public, max-age=3600' },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
