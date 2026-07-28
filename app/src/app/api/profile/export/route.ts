import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { getUserDir } from '@/lib/storage'
import fs from 'fs'
import { PassThrough } from 'stream'
import { ZipArchive } from 'archiver'

// Streams the user's entire data folder (all projects, assets, prompts, styles, config
// preferences) as a single zip. API keys are encrypted locally (config.json), not included
// here as plaintext — decrypting them requires this machine's CONFIG_ENCRYPTION_KEY anyway.
export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error

  const userDir = getUserDir(user.id)
  if (!fs.existsSync(userDir)) {
    return NextResponse.json({ error: 'No hay datos para exportar' }, { status: 404 })
  }

  try {
    const archive = new ZipArchive({ zlib: { level: 6 } })
    const stream = new PassThrough()

    // archiver's own docs: attach 'error' before finalize() — otherwise a mid-stream failure
    // (e.g. a file vanishing while being read) throws unhandled instead of surfacing here.
    const archiveError = new Promise<never>((_, reject) => archive.on('error', reject))

    archive.pipe(stream)
    archive.directory(userDir, false)
    archive.finalize()
    archiveError.catch(err => stream.destroy(err))

    // Adapt the Node PassThrough into a Web ReadableStream for the NextResponse body
    const webStream = new ReadableStream({
      start(controller) {
        stream.on('data', chunk => controller.enqueue(new Uint8Array(chunk)))
        stream.on('end', () => controller.close())
        stream.on('error', err => controller.error(err))
      },
      cancel() { stream.destroy() },
    })

    const filename = `framely-backup-${new Date().toISOString().slice(0, 10)}.zip`
    return new NextResponse(webStream, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
