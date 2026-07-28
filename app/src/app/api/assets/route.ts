import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readAssets, writeAssets, getAssetsDir } from '@/lib/storage'
import { randomUUID } from 'crypto'
import path from 'path'
import fs from 'fs'
import type { Asset, AssetTipo } from '@/lib/assets'

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error
  return NextResponse.json(readAssets(user.id))
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const ct = req.headers.get('content-type') ?? ''
    let nombre = '', alias = '', tipo: AssetTipo = 'personaje', prompt = '', id = ''
    let imagenFile: string | undefined

    if (ct.includes('multipart/form-data')) {
      const form = await req.formData()
      id = (form.get('id') as string) || randomUUID()
      nombre = ((form.get('nombre') as string) || '').toLowerCase().replace(/\s+/g, '_')
      alias = (form.get('alias') as string) || nombre
      tipo = (form.get('tipo') as AssetTipo) || 'personaje'
      prompt = (form.get('prompt') as string) || ''
      const file = form.get('imagen') as File | null
      if (file && file.size > 0) {
        const ext = file.name.split('.').pop() ?? 'jpg'
        imagenFile = `${id}.${ext}`
        const buf = Buffer.from(await file.arrayBuffer())
        fs.writeFileSync(path.join(getAssetsDir(user.id), imagenFile), buf)
      }
    } else {
      const body = await req.json()
      id = body.id || randomUUID()
      nombre = (body.nombre || '').toLowerCase().replace(/\s+/g, '_')
      alias = body.alias || nombre
      tipo = body.tipo || 'personaje'
      prompt = body.prompt || ''
    }

    if (!nombre) return NextResponse.json({ error: 'nombre requerido' }, { status: 400 })

    const assets = readAssets(user.id)
    const now = new Date().toISOString()
    const entry: Asset = { id, nombre, alias, tipo, prompt, imagenFile, creadoEn: now, actualizadoEn: now }
    const idx = assets.findIndex(a => a.id === id)
    if (idx >= 0) { assets[idx] = { ...assets[idx], ...entry, creadoEn: assets[idx].creadoEn } }
    else assets.push(entry)
    writeAssets(user.id, assets)
    return NextResponse.json(entry)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const body = await req.json() as Partial<Asset> & { id: string }
    if (!body.id) return NextResponse.json({ error: 'id requerido' }, { status: 400 })
    const assets = readAssets(user.id)
    const idx = assets.findIndex(a => a.id === body.id)
    if (idx === -1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (body.nombre) body.nombre = body.nombre.toLowerCase().replace(/\s+/g, '_')
    assets[idx] = { ...assets[idx], ...body, actualizadoEn: new Date().toISOString() }
    writeAssets(user.id, assets)
    return NextResponse.json(assets[idx])
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { id } = await req.json()
    const assets = readAssets(user.id)
    const asset = assets.find(a => a.id === id)
    if (asset?.imagenFile) {
      const imgPath = path.join(getAssetsDir(user.id), asset.imagenFile)
      try { if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath) } catch {}
    }
    writeAssets(user.id, assets.filter(a => a.id !== id))
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
