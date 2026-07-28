'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { Proyecto } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { Sparkles, Loader2, ChevronRight, Film, Undo2, Redo2, Save } from 'lucide-react'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'
const WARN = '#f59e0b'

// Modo Variable clips run 10-25s (grouped by however long a topic naturally takes), unlike VEO
// S clásico's fixed ~8s — a fragment whose (estimated, pre-audio) timing runs past this either
// gets cut off mid-sentence on export or needs the voice sped up noticeably to fit. Flagging it
// here, before audio/prompts are generated, is much cheaper than catching it after the fact.
const MAX_FRAGMENT_SEC = 25

function countWords(line: string) {
  const trimmed = line.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
  onNext: () => void
}

type Snapshot = { lines: string[]; timings: { start: number; end: number }[] }

export default function PasoVeoSContinuidadFragmentosView({ proyecto, onUpdate, onNext }: Props) {
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [segmentLines, setSegmentLines] = useState<string[]>([])
  const [segmentTimings, setSegmentTimings] = useState<{ start: number; end: number }[]>([])
  const [dirty, setDirty] = useState(false)
  const veoS = proyecto.continuidad

  const undoStack = useRef<Snapshot[]>([])
  const redoStack = useRef<Snapshot[]>([])

  useEffect(() => {
    if (veoS?.fragmentos?.length) {
      setSegmentLines(veoS.fragmentos.map(f => f.linea))
      setSegmentTimings(veoS.fragmentos.map(f => ({ start: f.inicioSeg, end: f.finSeg })))
      undoStack.current = []
      redoStack.current = []
      setDirty(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [veoS?.fragmentos, proyecto.id])

  function pushUndo(lines: string[], timings: { start: number; end: number }[]) {
    undoStack.current.push({ lines: [...lines], timings: [...timings] })
    redoStack.current = []
  }

  function applySnapshot(snap: Snapshot) {
    setSegmentLines([...snap.lines])
    setSegmentTimings([...snap.timings])
    setDirty(true)
  }

  const undo = useCallback(() => {
    const snap = undoStack.current.pop()
    if (!snap) return
    redoStack.current.push({ lines: [...segmentLines], timings: [...segmentTimings] })
    applySnapshot(snap)
  }, [segmentLines, segmentTimings])

  const redo = useCallback(() => {
    const snap = redoStack.current.pop()
    if (!snap) return
    undoStack.current.push({ lines: [...segmentLines], timings: [...segmentTimings] })
    applySnapshot(snap)
  }, [segmentLines, segmentTimings])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) { e.preventDefault(); redo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  function mergeLine(i: number) {
    pushUndo(segmentLines, segmentTimings)
    const newLines = [...segmentLines]
    const newTimings = [...segmentTimings]
    newLines[i] = newLines[i] + ' ' + newLines[i + 1]
    newTimings[i] = { start: newTimings[i].start, end: newTimings[i + 1].end }
    newLines.splice(i + 1, 1)
    newTimings.splice(i + 1, 1)
    setSegmentLines(newLines)
    setSegmentTimings(newTimings)
    setDirty(true)
  }

  function splitLine(lineIdx: number, charIdx: number) {
    const line = segmentLines[lineIdx]
    const part1 = line.slice(0, charIdx).trim()
    const part2 = line.slice(charIdx).trim()
    if (!part1 || !part2) return
    pushUndo(segmentLines, segmentTimings)
    const t1 = segmentTimings[lineIdx]
    const ratio = charIdx / line.length
    const mid = t1.start + (t1.end - t1.start) * ratio
    const newLines = [...segmentLines]
    const newTimings = [...segmentTimings]
    newLines.splice(lineIdx, 1, part1, part2)
    newTimings.splice(lineIdx, 1,
      { start: t1.start, end: Math.round(mid * 10) / 10 },
      { start: Math.round(mid * 10) / 10, end: t1.end }
    )
    setSegmentLines(newLines)
    setSegmentTimings(newTimings)
    setDirty(true)
  }

  function editLine(i: number, value: string) {
    const newLines = [...segmentLines]
    newLines[i] = value
    setSegmentLines(newLines)
    setDirty(true)
  }

  function onLineBlur() {
    pushUndo(segmentLines, segmentTimings)
  }

  async function guardarCambios() {
    setSaving(true)
    const lineas = segmentLines.map((text, i) => ({ text, start: segmentTimings[i]?.start ?? 0, end: segmentTimings[i]?.end ?? 0 }))
    const res = await fetch('/api/veos-continuidad/editar-fragmentos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id, lineas }),
    })
    const data = await res.json()
    setSaving(false)
    if (data.fragmentos) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      setDirty(false)
      toast.success(`${data.fragmentos.length} fragmentos guardados — el audio/prompts ya generados se reiniciaron`)
    } else {
      apiErrorToast(data.error || 'Error al guardar')
    }
  }

  async function fragmentar() {
    setGenerating(true)
    const res = await fetch('/api/veos-continuidad/fragmentar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyectoId: proyecto.id }),
    })
    const data = await res.json()
    setGenerating(false)
    if (data.fragmentos) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success(`${data.totalFragmentos} fragmentos de 10-25s creados`)
    } else {
      apiErrorToast(data.error || 'Error al fragmentar')
    }
  }

  if (!proyecto.paso1?.guionAprobado) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Guión requerido</p>
        <p className="text-sm" style={{ color: MUTED }}>Aprueba el guión primero para poder fragmentarlo.</p>
      </div>
    )
  }

  const canUndo = undoStack.current.length > 0
  const canRedo = redoStack.current.length > 0
  const totalDuration = segmentTimings.length > 0 ? segmentTimings[segmentTimings.length - 1]?.end ?? 0 : 0
  const overCount = segmentTimings.filter(t => (t.end - t.start) > MAX_FRAGMENT_SEC).length

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-base" style={{ color: TXT }}>Fragmentación (Continuidad)</h2>
          <p className="text-xs mt-0.5" style={{ color: MUTED }}>Divide el guión en clips de ~8 segundos para generar video externo por fragmento</p>
        </div>
        <div className="flex items-center gap-2">
          {segmentLines.length > 0 && (
            <>
              <button onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl+Z)"
                className="p-1.5 rounded-lg transition-all disabled:opacity-20" style={{ color: MUTED }}>
                <Undo2 className="w-4 h-4" />
              </button>
              <button onClick={redo} disabled={!canRedo} title="Rehacer (Ctrl+Y)"
                className="p-1.5 rounded-lg transition-all disabled:opacity-20" style={{ color: MUTED }}>
                <Redo2 className="w-4 h-4" />
              </button>
            </>
          )}
          {veoS?.fragmentos?.length ? (
            <button onClick={fragmentar} disabled={generating}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-all hover:opacity-80 disabled:opacity-40"
              style={{ background: 'rgba(43,122,255,0.1)', borderColor: 'rgba(43,122,255,0.35)', color: '#7ba7ff' }}
              title="Vuelve a fragmentar desde el guión actual — reemplaza los fragmentos existentes">
              <Film className="w-3.5 h-3.5" /> Re-fragmentar
            </button>
          ) : null}
        </div>
      </div>

      {!veoS?.fragmentos?.length ? (
        <button onClick={fragmentar} disabled={generating}
          className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
          style={{ background: AC, color: '#fff' }}>
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {generating ? 'Fragmentando...' : 'Fragmentar guión en clips de 10-25s'}
        </button>
      ) : (
        <>
          <div className="rounded-xl border p-4 flex items-center justify-between" style={{ background: CARD, borderColor: BORDER }}>
            <p className="text-sm" style={{ color: MUTED }}>
              <strong style={{ color: TXT }}>{segmentLines.length}</strong> fragmentos · {totalDuration.toFixed(1)}s total
              {overCount > 0 && (
                <span style={{ color: WARN }}> · {overCount} pasado{overCount === 1 ? '' : 's'} de {MAX_FRAGMENT_SEC}s</span>
              )}
            </p>
            {dirty ? (
              <button onClick={guardarCambios} disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-40"
                style={{ background: '#22c55e', color: '#fff' }}>
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {saving ? 'Guardando...' : 'Guardar cambios'}
              </button>
            ) : (
              <button onClick={onNext}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
                style={{ background: AC, color: '#fff' }}>
                Continuar a Voz/Audio <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Segment list — editable, split with Enter, merge with Backspace on empty or hover button */}
          <div className="rounded-2xl border overflow-hidden divide-y max-h-[60vh] overflow-y-auto"
            style={{ borderColor: BORDER }}>
            {segmentLines.map((line, i) => {
              const start = segmentTimings[i]?.start ?? 0
              const end = segmentTimings[i]?.end ?? 0
              const duracion = end - start
              const sobrePasado = duracion > MAX_FRAGMENT_SEC
              const words = countWords(line)
              return (
              <div key={i} className="group flex items-start gap-2 px-4 py-2.5 transition-colors"
                style={{
                  borderBottom: i < segmentLines.length - 1 ? `1px solid ${BORDER}` : 'none',
                  background: sobrePasado ? 'rgba(245,158,11,0.07)' : 'transparent',
                }}
                onMouseEnter={e => { if (!sobrePasado) e.currentTarget.style.background = 'rgba(240,244,255,0.02)' }}
                onMouseLeave={e => { e.currentTarget.style.background = sobrePasado ? 'rgba(245,158,11,0.07)' : 'transparent' }}>
                <span className="text-[10px] font-mono tabular-nums shrink-0 mt-1 w-28" style={{ color: sobrePasado ? WARN : 'rgba(240,244,255,0.2)' }}
                  title={sobrePasado ? `Supera los ${MAX_FRAGMENT_SEC}s del clip` : undefined}>
                  {start.toFixed(1)}s → {end.toFixed(1)}s ({duracion.toFixed(1)}s)
                </span>
                <span className="text-xs font-mono shrink-0 mt-1" style={{ color: 'rgba(240,244,255,0.2)' }}>#{i + 1}</span>
                <input
                  className="flex-1 bg-transparent text-sm outline-none min-w-0 py-0.5"
                  style={{ color: TXT, colorScheme: 'dark' }}
                  value={line}
                  onChange={e => editLine(i, e.target.value)}
                  onBlur={onLineBlur}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      splitLine(i, (e.target as HTMLInputElement).selectionStart ?? line.length)
                    }
                    if (e.key === 'Backspace' && line === '' && i > 0) {
                      e.preventDefault()
                      mergeLine(i - 1)
                    }
                  }}
                />
                <span className="text-[10px] font-mono tabular-nums shrink-0 mt-1 w-16 text-right"
                  style={{ color: words > 29 ? WARN : 'rgba(240,244,255,0.2)' }}
                  title="Palabras en la línea — más de ~29 no suele entrar en 25s de narración">
                  {words} palabra{words === 1 ? '' : 's'}
                </span>
                {i < segmentLines.length - 1 && (
                  <button onClick={() => mergeLine(i)}
                    className="opacity-0 group-hover:opacity-100 text-[10px] px-2 py-0.5 rounded transition-all"
                    style={{ color: MUTED, background: 'rgba(240,244,255,0.05)' }}
                    title="Fusionar con siguiente">
                    ↕ unir
                  </button>
                )}
              </div>
              )
            })}
          </div>

          <p className="text-xs px-3 py-2 rounded-xl" style={{ background: 'rgba(240,244,255,0.03)', color: 'rgba(240,244,255,0.25)' }}>
            💡 <strong style={{ color: 'rgba(240,244,255,0.4)' }}>Enter</strong> = dividir el fragmento en dos ·{' '}
            <strong style={{ color: 'rgba(240,244,255,0.4)' }}>Backspace</strong> en línea vacía = fusionar con el anterior ·{' '}
            <strong style={{ color: 'rgba(240,244,255,0.4)' }}>Ctrl+Z</strong> = deshacer.
            Guardar cambios reinicia audio/prompts ya generados para los fragmentos afectados.
          </p>
        </>
      )}
    </div>
  )
}
