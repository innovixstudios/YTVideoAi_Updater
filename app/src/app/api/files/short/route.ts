import { NextResponse } from 'next/server'
import { getShortsDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    const filename = url.searchParams.get('filename')
    if (!proyectoId || !filename) return NextResponse.json({ error: 'Missing params' }, { status: 400 })

    const filepath = path.join(getShortsDir(user.id, proyectoId), path.basename(filename))
    if (!fs.existsSync(filepath)) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const buffer = fs.readFileSync(filepath)
    return new NextResponse(Buffer.from(buffer), {
      headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
