import { NextResponse } from 'next/server'
import { readProject, getVeoSImagenesDir } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import path from 'path'
import fs from 'fs'
import { ZipArchive } from 'archiver'

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const url = new URL(req.url)
    const proyectoId = url.searchParams.get('proyectoId')
    if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

    const project = readProject(user.id, proyectoId)
    const fragmentos = project?.veoSVariable?.fragmentos?.filter(f => f.imagenGenerada && f.nombreArchivoImagen) ?? []
    if (!fragmentos.length) return NextResponse.json({ error: 'No hay imágenes generadas' }, { status: 400 })

    const dir = getVeoSImagenesDir(user.id, proyectoId)

    // Build the whole zip in memory (fragment images are a few MB each — fine), avoiding
    // streaming into the Response, which can crash the dev server on client abort.
    const archive = new ZipArchive({ zlib: { level: 0 } }) // PNGs are already compressed
    const chunks: Buffer[] = []
    archive.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<void>((resolve, reject) => {
      archive.on('end', () => resolve())
      archive.on('error', reject)
    })

    for (const f of fragmentos) {
      const fp = path.join(dir, f.nombreArchivoImagen!)
      if (!fs.existsSync(fp)) continue
      // Numbered by fragment so the external video tool's clips line up 1:1
      const ext = (f.nombreArchivoImagen!.split('.').pop() || 'png').toLowerCase()
      archive.file(fp, { name: `${f.index}.${ext}` })
    }
    await archive.finalize()
    await done

    const zipBuffer = Buffer.concat(chunks)
    const safeName = (project!.nombre || 'imagenes').replace(/[^\w\-áéíóúüñÁÉÍÓÚÜÑ ]/g, '').trim() || 'imagenes'
    return new NextResponse(zipBuffer, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Length': String(zipBuffer.length),
        'Content-Disposition': `attachment; filename="${encodeURIComponent(safeName)}-imagenes.zip"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
