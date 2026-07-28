// Shared import+export logic for one Modo Masivo idea — used by both the periodic folder watcher
// (procesar/route.ts) and the on-demand "Reintentar exportar" endpoint, so a single ffmpeg/import
// failure (a missing/corrupt clip file, etc.) can be retried for just that one idea without
// waiting for the next watcher tick.
import { readProject, readLote, writeLote, getProjectDir } from '@/lib/storage'
import type { Lote, LoteIdea } from '@/types'
import fs from 'fs'
import path from 'path'

export function sanitizeFilename(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, '').trim().slice(0, 120) || 'video'
}

export function uniquePath(dir: string, baseName: string, ext: string): string {
  let candidate = path.join(dir, `${baseName}${ext}`)
  let n = 2
  while (fs.existsSync(candidate)) { candidate = path.join(dir, `${baseName} (${n})${ext}`); n++ }
  return candidate
}

// Mutates `item` (estado/error/errorFase) and persists `lote` itself — callers just need to
// re-read/return the lote afterward.
//
// Guards against double-export: a slow ffmpeg export can easily run past the 60s watcher poll
// interval, so a second overlapping tick (or a manual "Reintentar exportar" click while the
// watcher is mid-export) could otherwise import+export the SAME idea twice, producing duplicate
// video files. Re-reads the lote fresh from disk and bails if another run already claimed this
// idea (`procesando`) — narrows the race window a plain in-memory flag on the caller's already-
// loaded `lote` object couldn't catch, since two separate requests each load their own copy.
export async function procesarIdeaExport(
  userId: string,
  lote: Lote,
  item: LoteIdea,
  filesByNumber: Map<number, string>,
  exportDir: string,
  origin: string,
  cookie: string
): Promise<void> {
  if (!item.proyectoId || item.startIndex === undefined || item.endIndex === undefined) {
    throw new Error('Esta idea todavía no tiene planos numerados')
  }

  const fresh = readLote(userId, lote.id)
  const freshItem = fresh?.ideas.find(i => i.id === item.id)
  if (freshItem?.procesando) throw new Error('Ya se está exportando esta idea en otra corrida')
  item.procesando = true
  writeLote(userId, lote)

  const importRoute = lote.modo === 'dialogo' ? '/api/veos-drama/importar-video' : '/api/veos/importar-video'
  const exportRoute = lote.modo === 'dialogo' ? '/api/veos-drama/exportar' : '/api/veos/exportar'

  try {
    // Import each clip, mapped from its global number back to this project's local fragment index.
    for (let n = item.startIndex; n <= item.endIndex; n++) {
      const filename = filesByNumber.get(n)
      if (!filename) throw new Error(`Falta el clip #${n} en la carpeta de videos`)
      const buffer = fs.readFileSync(path.join(lote.videosDir, filename))
      const localIndex = n - item.startIndex + 1
      const ext = (filename.split('.').pop() || 'mp4').toLowerCase()
      const isImage = /^(jpe?g|png|webp)$/.test(ext)
      const fd = new FormData()
      fd.append('proyectoId', item.proyectoId)
      fd.append('index', String(localIndex))
      fd.append('video', new Blob([new Uint8Array(buffer)], { type: isImage ? `image/${ext}` : 'video/mp4' }), filename)
      const impRes = await fetch(origin + importRoute, { method: 'POST', headers: { cookie }, body: fd })
      if (!impRes.ok) throw new Error(`Error importando plano #${localIndex}: ${(await impRes.json().catch(() => ({}))).error ?? impRes.status}`)
    }

    // Export — same route the manual editor uses, just triggered server-side.
    const expRes = await fetch(origin + exportRoute, {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ proyectoId: item.proyectoId }),
    })
    const expBody = await expRes.text()

    // The export route responds either with a single JSON error (validation failures like
    // "faltan fragmentos") or an ndjson stream ending in a 'done'/'error'/'cancelled' event —
    // draining it without reading it would silently swallow the real reason.
    let exportErrMsg: string | undefined
    if (!expRes.ok) {
      try { exportErrMsg = JSON.parse(expBody).error } catch { exportErrMsg = `HTTP ${expRes.status}` }
    } else {
      for (const line of expBody.trim().split('\n')) {
        if (!line) continue
        try {
          const ev = JSON.parse(line)
          if (ev.type === 'error') exportErrMsg = ev.error
          else if (ev.type === 'cancelled') exportErrMsg = 'Exportación cancelada'
        } catch { /* not a JSON line */ }
      }
    }
    if (exportErrMsg) throw new Error(`Exportación falló: ${exportErrMsg}`)

    const project = readProject(userId, item.proyectoId)
    if (!project?.paso4?.videoGenerado || !project.paso4.nombreArchivo) {
      throw new Error('La exportación no terminó de generar el video (sin mensaje de error específico)')
    }

    const sourcePath = path.join(getProjectDir(userId, item.proyectoId), 'paso4', project.paso4.nombreArchivo)
    const destPath = uniquePath(exportDir, sanitizeFilename(item.titulo), '.mp4')
    fs.copyFileSync(sourcePath, destPath)

    item.estado = 'exportado'
    item.error = undefined
    item.errorFase = undefined
    item.procesando = false
    item.exportFilename = path.basename(destPath)
    writeLote(userId, lote)
  } catch (e) {
    item.estado = 'error'
    item.error = String(e)
    item.errorFase = 'export'
    item.procesando = false
    writeLote(userId, lote)
    throw e
  }
}
