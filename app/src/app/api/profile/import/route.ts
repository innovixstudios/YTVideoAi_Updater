import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { getUserDir } from '@/lib/storage'
import unzipper from 'unzipper'
import path from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'

// Restores a backup zip (from /api/profile/export) into the user's data folder. Overwrites files
// that exist in the zip, leaves everything else untouched (non-destructive merge, not a wipe).
//
// Streams the upload straight to a temp file, then extracts entry-by-entry straight to disk —
// never holding the whole (possibly multi-GB, full of generated images/video) backup in a
// single in-memory buffer, which is what used to throw "Array buffer allocation failed" on
// large backups.
export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const filename = decodeURIComponent(req.headers.get('x-filename') ?? '')
  if (filename && !filename.endsWith('.zip')) {
    return NextResponse.json({ error: 'El archivo debe ser un .zip' }, { status: 400 })
  }
  if (!req.body) return NextResponse.json({ error: 'Sin archivo' }, { status: 400 })

  const tmpFile = path.join(os.tmpdir(), `framely-import-${randomUUID()}.zip`)
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await pipeline(Readable.fromWeb(req.body as any), fs.createWriteStream(tmpFile))
    if (!fs.statSync(tmpFile).size) return NextResponse.json({ error: 'Sin archivo' }, { status: 400 })

    let directory
    try {
      directory = await unzipper.Open.file(tmpFile)
    } catch {
      return NextResponse.json({ error: 'El .zip está corrupto o no es válido' }, { status: 400 })
    }

    const entries = directory.files.filter(f => f.type === 'File')
    if (!entries.length) return NextResponse.json({ error: 'El backup está vacío' }, { status: 400 })

    // Sanity check: a real backup always has at least a config.json or a projects/ folder at the root
    const looksLikeBackup = entries.some(f => f.path === 'config.json' || f.path.startsWith('projects/') || f.path.startsWith('assets'))
    if (!looksLikeBackup) {
      return NextResponse.json({ error: 'Este archivo no parece ser un backup de Framely Studio' }, { status: 400 })
    }

    const userDir = getUserDir(user.id)
    let written = 0
    for (const entry of entries) {
      // Guard against zip-slip / path traversal — reject anything that resolves outside userDir
      const target = path.join(userDir, entry.path)
      if (!target.startsWith(path.resolve(userDir) + path.sep) && target !== path.resolve(userDir)) continue
      fs.mkdirSync(path.dirname(target), { recursive: true })
      await pipeline(entry.stream(), fs.createWriteStream(target))
      written++
    }

    return NextResponse.json({ ok: true, filesRestored: written })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  } finally {
    fs.unlink(tmpFile, () => {})
  }
}
