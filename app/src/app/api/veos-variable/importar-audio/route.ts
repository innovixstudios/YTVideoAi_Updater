import { NextResponse } from 'next/server'
import { readProject, writeProject, saveVeoSFragmentoAudio } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'
import { ffmpegBinPath } from '@/lib/ffmpeg-utils'
import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'

// saveVeoSFragmentoAudio always writes as .mp3 (the rest of the pipeline — ffmpeg export mixing
// — assumes mp3), but audio generated in an external tool could come back as wav/m4a/whatever —
// transcode anything that isn't already mp3 before saving, same idea as wavToMp3 in
// ffmpeg-utils.ts (that one's Piper-specific, this one takes an arbitrary input container).
function transcodeToMp3(inputPath: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const outPath = path.join(os.tmpdir(), `veos-audio-${randomUUID()}.mp3`)
    const proc = spawn(ffmpegBinPath, ['-i', inputPath, '-codec:a', 'libmp3lame', '-qscale:a', '2', '-y', outPath])
    let stderr = ''
    proc.stderr.on('data', d => { stderr += d.toString() })
    proc.on('error', reject)
    proc.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg falló al convertir el audio: ${stderr.slice(0, 300)}`))
      try {
        const buf = fs.readFileSync(outPath)
        fs.unlink(outPath, () => {})
        resolve(buf)
      } catch (e) { reject(e) }
    })
  })
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error
  try {
    const fd = await req.formData()
    const proyectoId = fd.get('proyectoId') as string | null
    const indexRaw = fd.get('index') as string | null
    const file = fd.get('audio') as File | null
    if (!proyectoId || !indexRaw || !file) return NextResponse.json({ error: 'Missing params' }, { status: 400 })

    const index = parseInt(indexRaw, 10)
    const project = readProject(user.id, proyectoId)
    if (!project?.veoSVariable) return NextResponse.json({ error: 'No veoS data' }, { status: 400 })
    const frag = project.veoSVariable.fragmentos.find(f => f.index === index)
    if (!frag) return NextResponse.json({ error: `Fragment ${index} not found` }, { status: 404 })

    const isMp3 = file.type === 'audio/mpeg' || /\.mp3$/i.test(file.name)
    let buffer: Buffer = Buffer.from(await file.arrayBuffer())
    if (!isMp3) {
      const ext = path.extname(file.name) || '.wav'
      const tmpIn = path.join(os.tmpdir(), `veos-audio-in-${randomUUID()}${ext}`)
      fs.writeFileSync(tmpIn, buffer)
      try {
        buffer = await transcodeToMp3(tmpIn)
      } finally {
        fs.unlink(tmpIn, () => {})
      }
    }

    const filename = saveVeoSFragmentoAudio(user.id, proyectoId, index, buffer)
    frag.audioGenerado = true
    frag.nombreArchivoAudio = filename
    writeProject(user.id, project)

    return NextResponse.json({ filename, index })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
