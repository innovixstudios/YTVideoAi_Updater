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
    const filename = url.searchParams.get('filename')
    if (!proyectoId || !filename) return NextResponse.json({ error: 'Missing params' }, { status: 400 })

    const filepath = path.join(getProjectDir(user.id, proyectoId), 'paso1', 'personajes', filename)
    if (!fs.existsSync(filepath)) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const buffer = fs.readFileSync(filepath)
    return new NextResponse(buffer, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
