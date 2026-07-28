import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { getAssetsDir } from '@/lib/storage'
import path from 'path'
import fs from 'fs'

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const { searchParams } = new URL(req.url)
  const file = searchParams.get('file')
  if (!file || file.includes('..')) return NextResponse.json({ error: 'Invalid' }, { status: 400 })
  const imgPath = path.join(getAssetsDir(user.id), file)
  if (!fs.existsSync(imgPath)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const buf = fs.readFileSync(imgPath)
  const ext = path.extname(file).slice(1)
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  return new Response(buf, { headers: { 'Content-Type': mime, 'Cache-Control': 'public, max-age=31536000' } })
}
