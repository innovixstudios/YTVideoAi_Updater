import { NextResponse } from 'next/server'
import { readProject } from '@/lib/storage'
import { requireUser } from '@/lib/supabase/api-auth'

function toSRTTime(s: number): string {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  const ms = Math.round((s % 1) * 1000)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '00')}:${String(sec).padStart(2, '00')},${String(ms).padStart(3, '000')}`
}

function toVTTTime(s: number): string {
  return toSRTTime(s).replace(',', '.')
}

export async function GET(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const url = new URL(req.url)
  const proyectoId = url.searchParams.get('proyectoId')
  const format = url.searchParams.get('format') ?? 'srt' // 'srt' | 'vtt'

  if (!proyectoId) return NextResponse.json({ error: 'Missing proyectoId' }, { status: 400 })

  const project = readProject(user.id, proyectoId)
  // Classic pipeline has a real transcript; VEO S has no separate transcription step but each
  // fragment's own line + timing (inicioSeg/finSeg) is exactly the same shape — reuse it.
  const segs = project?.paso3?.transcriptSegments?.length
    ? project.paso3.transcriptSegments
    : project?.veoS?.fragmentos?.length
      ? [...project.veoS.fragmentos].sort((a, b) => a.index - b.index).map(f => ({ text: f.linea, start: f.inicioSeg, end: f.finSeg }))
      : undefined
  if (!segs?.length) return NextResponse.json({ error: 'No transcript segments' }, { status: 404 })

  let content: string
  if (format === 'vtt') {
    content = 'WEBVTT\n\n' + segs.map((s, i) =>
      `${i + 1}\n${toVTTTime(s.start)} --> ${toVTTTime(s.end)}\n${s.text}`
    ).join('\n\n')
  } else {
    content = segs.map((s, i) =>
      `${i + 1}\n${toSRTTime(s.start)} --> ${toSRTTime(s.end)}\n${s.text}`
    ).join('\n\n')
  }

  const nombre = project?.nombre?.replace(/[^a-z0-9_\- ]/gi, '') ?? 'subtitulos'
  return new NextResponse(content, {
    headers: {
      'Content-Type': format === 'vtt' ? 'text/vtt' : 'text/plain',
      'Content-Disposition': `attachment; filename="${nombre}.${format}"`,
    },
  })
}
