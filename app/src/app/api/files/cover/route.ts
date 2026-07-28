import { NextResponse } from 'next/server'
import { getProjectDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'

// Serves the auto-extracted video-frame cover (paso4/cover.jpg) — the dashboard's fallback
// thumbnail for projects with no paso2 images (VEO S/Variable/Continuidad/Drama).
export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

    const filepath = path.join(getProjectDir(user.id, proyectoId), 'paso4', 'cover.jpg')
    if (!fs.existsSync(filepath)) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const buffer = fs.readFileSync(filepath)
    return new NextResponse(buffer, {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
