import { NextResponse } from 'next/server'
import { getProjectDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const { searchParams } = new URL(req.url)
  const proyectoId = searchParams.get('proyectoId')
  if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

  const filePath = path.join(getProjectDir(user.id, proyectoId), 'paso4', 'video.mp4')
  if (!fs.existsSync(filePath)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const stat = fs.statSync(filePath)
  const fileSize = stat.size
  const range = req.headers.get('range')

  // Plain buffered reads (fs.readSync), not fs.createReadStream piped as a web ReadableStream —
  // a Node ReadStream can throw "Controller is already closed" if the client aborts mid-request
  // (e.g. rapid seeking), an uncaught exception that crashes the whole dev server. Same fix
  // already applied to the audio route after it took down the server repeatedly.
  if (range) {
    const match = /bytes=(\d+)-(\d+)?/.exec(range)
    const start = match ? parseInt(match[1], 10) : 0
    const end = match?.[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1
    if (start >= fileSize || start > end) {
      return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${fileSize}` } })
    }
    const chunk = Buffer.alloc(end - start + 1)
    const fd = fs.openSync(filePath, 'r')
    try { fs.readSync(fd, chunk, 0, chunk.length, start) } finally { fs.closeSync(fd) }
    return new NextResponse(chunk, {
      status: 206,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Content-Length': String(chunk.length),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      },
    })
  }

  const buffer = fs.readFileSync(filePath)
  return new NextResponse(buffer, {
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(fileSize),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
    },
  })
}
