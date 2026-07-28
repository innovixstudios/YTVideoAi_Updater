import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readAssets } from '@/lib/storage'
import path from 'path'
import fs from 'fs'

// Serves an asset's externally-linked image (see /api/assets/link-images-folder) straight from
// wherever it lives on disk — never copied into app storage. Takes an asset id (not a raw path)
// so the client can never point this at an arbitrary path; the actual filesystem path was
// already vetted (exists, is a real file) when the folder was linked.
export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Invalid' }, { status: 400 })

  const asset = readAssets(user.id).find(a => a.id === id)
  if (!asset?.imagenFileExterno || !fs.existsSync(asset.imagenFileExterno)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const buf = fs.readFileSync(asset.imagenFileExterno)
  const ext = path.extname(asset.imagenFileExterno).slice(1).toLowerCase()
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  return new Response(buf, { headers: { 'Content-Type': mime, 'Cache-Control': 'no-cache' } })
}
