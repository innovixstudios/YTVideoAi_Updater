'use client'
import type { Proyecto } from '@/types'

const STORAGE_KEY = 'framely_export_dir'

// Bridged in by src/preload-main.js (Electron main window only) — undefined if this ever runs
// outside the desktop shell.
interface FramelyBridge {
  fs: {
    pickFolder: () => Promise<string | null>
    writeExportPack: (payload: { baseDir: string; folderName: string; files: { name: string; data: Uint8Array }[] }) =>
      Promise<{ ok: boolean; folder?: string; filesWritten?: number; error?: string }>
  }
  shell?: {
    showItemInFolder: (filePath: string) => Promise<void>
    openPath: (filePath: string) => Promise<string>
  }
}
declare global {
  interface Window { framely?: FramelyBridge }
}

export function getExportDir(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem(STORAGE_KEY)
}

export function setExportDir(dir: string) {
  localStorage.setItem(STORAGE_KEY, dir)
}

export async function pickExportDir(): Promise<string | null> {
  if (!window.framely) throw new Error('Solo disponible en la app de escritorio')
  const dir = await window.framely.fs.pickFolder()
  if (dir) setExportDir(dir)
  return dir
}

async function fetchBytes(url: string): Promise<Uint8Array | null> {
  const res = await fetch(url)
  if (!res.ok) return null
  return new Uint8Array(await res.arrayBuffer())
}

function buildSeoTxt(proyecto: Proyecto): string {
  const p1 = proyecto.paso1
  const lines: string[] = []
  lines.push(`=== ${proyecto.nombre} ===`, '')
  if (p1?.titulosSEO?.length) {
    lines.push('TÍTULOS', ...p1.titulosSEO.map((t, i) => `${i + 1}. ${t}`), '')
  }
  if (p1?.descripcion) {
    lines.push('DESCRIPCIÓN', p1.descripcion, '')
  }
  if (p1?.etiquetas) {
    lines.push('ETIQUETAS', p1.etiquetas, '')
  }
  if (p1?.titulosMiniatura?.length) {
    lines.push('TÍTULOS DE MINIATURA (ideas)', ...p1.titulosMiniatura.map((t, i) => `${i + 1}. ${t}`), '')
  }
  return lines.join('\n')
}

// Assembles video + SRT + thumbnails + a YouTube-info .txt and writes them straight into
// <carpeta de exportación>/<nombre del proyecto>/ via the Electron bridge — no zip, no
// re-choosing a folder each time.
export async function exportYouTubePack(proyecto: Proyecto, onProgress?: (status: string) => void): Promise<{ folder: string; filesWritten: number }> {
  const baseDir = getExportDir()
  if (!baseDir) throw new Error('Configura una carpeta de exportación primero (Configuración → Exportación)')
  if (!window.framely) throw new Error('Solo disponible en la app de escritorio')

  const files: { name: string; data: Uint8Array }[] = []

  if (proyecto.paso4?.videoGenerado) {
    onProgress?.('Descargando video…')
    const video = await fetchBytes(`/api/files/video?proyectoId=${proyecto.id}`)
    if (video) files.push({ name: 'video.mp4', data: video })
  }

  onProgress?.('Descargando subtítulos…')
  const srt = await fetchBytes(`/api/generate/subtitles?proyectoId=${proyecto.id}&format=srt`)
  if (srt) files.push({ name: 'subtitulos.srt', data: srt })

  const miniaturas = (proyecto.paso1?.conceptosMiniaturas ?? []).filter(m => m.imagenGenerada && m.nombreArchivo)
  if (miniaturas.length) onProgress?.('Descargando miniaturas…')
  for (const m of miniaturas) {
    const bytes = await fetchBytes(`/api/files/miniatura?proyectoId=${proyecto.id}&filename=${m.nombreArchivo}`)
    if (bytes) files.push({ name: `miniatura-${m.numero}.png`, data: bytes })
  }

  const seoTxt = buildSeoTxt(proyecto)
  files.push({ name: 'youtube-info.txt', data: new TextEncoder().encode(seoTxt) })

  if (!files.length) throw new Error('No hay nada para exportar todavía')

  onProgress?.('Guardando en disco…')
  const result = await window.framely.fs.writeExportPack({ baseDir, folderName: proyecto.nombre, files })
  if (!result.ok) throw new Error(result.error ?? 'Error al escribir los archivos')
  return { folder: result.folder!, filesWritten: result.filesWritten! }
}
