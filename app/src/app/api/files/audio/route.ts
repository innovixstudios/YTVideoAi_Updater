import { NextResponse } from 'next/server'
import { getProjectDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

    const filepath = path.join(getProjectDir(user.id, proyectoId), 'paso3', 'audio.mp3')
    if (!fs.existsSync(filepath)) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const stat = fs.statSync(filepath)
    const fileSize = stat.size

    // <audio> needs HTTP Range support (206 Partial Content) to seek within a large file
    // that isn't fully downloaded yet — without it, browsers silently reset unbuffered seeks.
    // Read the requested chunk into a plain Buffer (no streams) — a Node ReadStream piped
    // through Readable.toWeb can throw "Controller is already closed" if the client aborts
    // mid-request (e.g. rapid seeking), and that throw is uncaught and crashes the whole
    // dev server. Ranges here are small enough that buffering is a non-issue.
    const range = req.headers.get('range')
    if (range) {
      const match = /bytes=(\d+)-(\d+)?/.exec(range)
      const start = match ? parseInt(match[1], 10) : 0
      const end = match?.[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1
      if (start >= fileSize || start > end) {
        return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${fileSize}` } })
      }
      const chunk = Buffer.alloc(end - start + 1)
      const fd = fs.openSync(filepath, 'r')
      try { fs.readSync(fd, chunk, 0, chunk.length, start) } finally { fs.closeSync(fd) }
      return new NextResponse(chunk, {
        status: 206,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Content-Length': String(chunk.length),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        },
      })
    }

    const buffer = fs.readFileSync(filepath)
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(fileSize),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
