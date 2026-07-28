import { NextResponse } from 'next/server'
import { getVeoSVideosDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

const MIME: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    const filename = url.searchParams.get('filename')
    if (!proyectoId || !filename) return NextResponse.json({ error: 'Missing params' }, { status: 400 })

    const filepath = path.join(getVeoSVideosDir(user.id, proyectoId), filename)
    if (!fs.existsSync(filepath)) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const ext = (filename.split('.').pop() || 'mp4').toLowerCase()
    const contentType = MIME[ext] ?? 'video/mp4'
    const stat = fs.statSync(filepath)
    const fileSize = stat.size

    // <video> needs Range support (206) to seek. Plain buffered reads (not streams) —
    // a Node ReadStream piped through Readable.toWeb can throw on client-abort mid-seek,
    // an uncaught exception that crashes the whole dev server (learned the hard way on
    // the audio route).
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
          'Content-Type': contentType,
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Content-Length': String(chunk.length),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        },
      })
    }

    const buffer = fs.readFileSync(filepath)
    return new NextResponse(buffer, {
      headers: { 'Content-Type': contentType, 'Content-Length': String(fileSize), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
