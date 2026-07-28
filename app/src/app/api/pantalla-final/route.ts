import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { readConfig, writeConfig, getPantallaFinalDir } from '@/lib/storage'
import path from 'path'
import fs from 'fs'

const VIDEO_EXT = /\.(mp4|mov|webm|mkv)$/i
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i

// Raw binary body (not multipart/FormData — see musica/upload/route.ts for why).
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const duracionParam = url.searchParams.get('duracionSegundos')
    const filename = decodeURIComponent(req.headers.get('x-filename') ?? 'pantalla-final')
    const arrayBuffer = await req.arrayBuffer()
    if (!arrayBuffer.byteLength) return NextResponse.json({ error: 'Sin archivo' }, { status: 400 })

    const esVideo = VIDEO_EXT.test(filename)
    if (!esVideo && !IMAGE_EXT.test(filename)) {
      return NextResponse.json({ error: 'Formato no soportado — usá mp4/mov/webm o jpg/png/webp' }, { status: 400 })
    }
    const duracionSegundos = Number(duracionParam)
    if (!esVideo && (!duracionParam || !(duracionSegundos > 0))) {
      return NextResponse.json({ error: 'Falta la duración en segundos para la imagen' }, { status: 400 })
    }

    const dir = getPantallaFinalDir(user.id)
    // Only one end screen at a time — clear whatever was there before (could be a different
    // extension than the new upload).
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { force: true })

    const ext = path.extname(filename) || (esVideo ? '.mp4' : '.jpg')
    const savedName = `end-screen${ext}`
    fs.writeFileSync(path.join(dir, savedName), Buffer.from(arrayBuffer))

    const config = await readConfig(user.id)
    config.pantallaFinal = {
      nombreArchivo: savedName,
      esVideo,
      duracionSegundos: esVideo ? undefined : duracionSegundos,
    }
    await writeConfig(user.id, config)

    return NextResponse.json({ pantallaFinal: config.pantallaFinal })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE() {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const dir = getPantallaFinalDir(user.id)
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { force: true })
    const config = await readConfig(user.id)
    delete config.pantallaFinal
    await writeConfig(user.id, config)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
