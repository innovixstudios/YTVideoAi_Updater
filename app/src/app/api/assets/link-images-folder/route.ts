import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readAssets, writeAssets } from '@/lib/storage'
import { normalizeNombre } from '@/lib/assets'
import path from 'path'
import fs from 'fs'

const EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp'])

// Links "personaje" assets to images that stay wherever the user has them on disk — matched by
// filename-without-extension against the asset's alias, NOT copied into the app's own storage.
// The app runs on the user's own machine, so reading an absolute path they supply here is no
// different from them opening the file directly; this only ever reads image files, never
// executes or exposes anything beyond what the user pointed it at.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const { folder } = await req.json() as { folder: string }
    if (!folder?.trim()) return NextResponse.json({ error: 'Ruta de carpeta requerida' }, { status: 400 })
    const dir = folder.trim()
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      return NextResponse.json({ error: 'Esa carpeta no existe (revisá la ruta)' }, { status: 400 })
    }

    const files = fs.readdirSync(dir).filter(f => EXTS.has(path.extname(f).toLowerCase()))
    const assets = readAssets(user.id)
    const personajes = assets.filter(a => a.tipo === 'personaje')

    const vinculados: string[] = []
    const sinMatch: string[] = []
    for (const file of files) {
      const base = normalizeNombre(path.basename(file, path.extname(file)))
      const asset = personajes.find(a => normalizeNombre(a.alias) === base || normalizeNombre(a.nombre) === base)
      if (!asset) { sinMatch.push(file); continue }
      asset.imagenFileExterno = path.join(dir, file)
      asset.actualizadoEn = new Date().toISOString()
      vinculados.push(asset.alias)
    }

    writeAssets(user.id, assets)
    return NextResponse.json({ vinculados: vinculados.length, nombres: vinculados, sinMatch })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
