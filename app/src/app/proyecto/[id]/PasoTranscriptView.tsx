'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { Proyecto, TranscriptSegment } from '@/types'
import { toast } from 'sonner'
import { apiErrorToast } from '@/lib/api-error-toast'
import { playCompletionSound } from '@/lib/sound-alert'
import { CheckCircle, Loader2, RefreshCw, Scissors, Sparkles, Undo2, Redo2 } from 'lucide-react'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

interface Props {
  proyecto: Proyecto
  onUpdate: (p: Proyecto) => void
  onApproved: () => void
}

type Snapshot = { lines: string[]; timings: { start: number; end: number }[] }

export default function PasoTranscriptView({ proyecto, onUpdate, onApproved }: Props) {
  const [segmentLines, setSegmentLines] = useState<string[]>([])
  const [segmentTimings, setSegmentTimings] = useState<{ start: number; end: number }[]>([])
  const [transcribing, setTranscribing] = useState(false)
  const [saving, setSaving] = useState(false)

  const undoStack = useRef<Snapshot[]>([])
  const redoStack = useRef<Snapshot[]>([])

  const paso3 = proyecto.paso3
  const hasSegments = (paso3?.transcriptSegments?.length ?? 0) > 0
  const isApproved = !!paso3?.transcriptAprobado

  useEffect(() => {
    if (paso3?.transcriptSegments?.length) {
      const lines = paso3.transcriptSegments.map(s => s.text)
      const timings = paso3.transcriptSegments.map(s => ({ start: s.start, end: s.end }))
      setSegmentLines(lines)
      setSegmentTimings(timings)
      undoStack.current = []
      redoStack.current = []
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso3?.transcriptSegments?.length, proyecto.id])

  // Auto-transcribe on mount if audio exists but no segments yet
  useEffect(() => {
    if (paso3?.audioGenerado && !paso3?.transcriptSegments?.length) {
      runTranscribe()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pushUndo(lines: string[], timings: { start: number; end: number }[]) {
    undoStack.current.push({ lines: [...lines], timings: [...timings] })
    redoStack.current = []
  }

  function applySnapshot(snap: Snapshot) {
    setSegmentLines([...snap.lines])
    setSegmentTimings([...snap.timings])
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

  async function runTranscribe() {
    if (transcribing) return
    setTranscribing(true)
    toast.loading('Transcribiendo audio… con audios largos puede tardar varios minutos', { id: 'transcribe' })
    try {
      const res = await fetch('/api/generate/transcribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: proyecto.id }),
      })
      const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))

      if (data.segments?.length) {
        const segs: TranscriptSegment[] = data.segments
        setSegmentLines(segs.map(s => s.text))
        setSegmentTimings(segs.map(s => ({ start: s.start, end: s.end })))
        undoStack.current = []
        redoStack.current = []
        const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
        onUpdate(updated)
        playCompletionSound()
        toast.success(`Transcripción lista — ${segs.length} segmentos`, { id: 'transcribe' })
      } else {
        apiErrorToast(data.error || 'Error al transcribir', { id: 'transcribe' })
      }
    } catch (e) {
      toast.error('Error al transcribir: ' + String(e), { id: 'transcribe' })
    } finally {
      setTranscribing(false)
    }
  }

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
  }

  function editLine(i: number, value: string) {
    const newLines = [...segmentLines]
    newLines[i] = value
    setSegmentLines(newLines)
  }

  function onLineBlur() {
    pushUndo(segmentLines, segmentTimings)
  }

  async function approveSegments() {
    setSaving(true)
    const segments: TranscriptSegment[] = segmentLines.map((text, i) => ({
      text,
      start: segmentTimings[i]?.start ?? 0,
      end: segmentTimings[i]?.end ?? 0,
    }))
    const res = await fetch(`/api/projects/${proyecto.id}/transcript`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ segments }),
    })
    setSaving(false)
    if (res.ok) {
      const updated = await (await fetch(`/api/projects/${proyecto.id}`)).json()
      onUpdate(updated)
      toast.success(`${segments.length} planos aprobados`)
      onApproved()
    } else {
      toast.error('Error al guardar')
    }
  }

  const totalDuration = segmentTimings.length > 0 ? segmentTimings[segmentTimings.length - 1]?.end ?? 0 : 0
  const canUndo = undoStack.current.length > 0
  const canRedo = redoStack.current.length > 0

  if (!paso3?.audioGenerado) {
    return (
      <div className="rounded-2xl border p-6 text-center space-y-2"
        style={{ background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.2)' }}>
        <p className="font-semibold text-sm" style={{ color: '#f59e0b' }}>Audio requerido</p>
        <p className="text-sm" style={{ color: MUTED }}>Genera el audio primero (Paso 2) para poder transcribir.</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Scissors className="w-4 h-4" style={{ color: AC }} />
            <h2 className="font-bold text-base" style={{ color: TXT }}>División de planos</h2>
            {segmentLines.length > 0 && (
              <span className="text-xs px-2 py-0.5 rounded font-mono"
                style={{ background: 'rgba(43,122,255,0.1)', color: AC }}>
                {segmentLines.length} planos · {totalDuration.toFixed(1)}s
              </span>
            )}
          </div>
          <p className="text-xs" style={{ color: MUTED }}>
            Cada línea = un plano visual. Ajusta según tu guión.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {segmentLines.length > 0 && (
            <>
              <button onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl+Z)"
                className="p-1.5 rounded-lg transition-all disabled:opacity-20"
                style={{ color: MUTED }}
                onMouseEnter={e => (e.currentTarget.style.color = TXT)}
                onMouseLeave={e => (e.currentTarget.style.color = MUTED)}>
                <Undo2 className="w-4 h-4" />
              </button>
              <button onClick={redo} disabled={!canRedo} title="Rehacer (Ctrl+Y)"
                className="p-1.5 rounded-lg transition-all disabled:opacity-20"
                style={{ color: MUTED }}
                onMouseEnter={e => (e.currentTarget.style.color = TXT)}
                onMouseLeave={e => (e.currentTarget.style.color = MUTED)}>
                <Redo2 className="w-4 h-4" />
              </button>
            </>
          )}
          {transcribing ? (
            <div className="flex items-center gap-2 text-sm" style={{ color: MUTED }}>
              <Loader2 className="w-4 h-4 animate-spin" /> Transcribiendo...
            </div>
          ) : (
            <button onClick={runTranscribe}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border text-sm font-medium transition-all hover:opacity-80"
              style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: MUTED }}>
              {hasSegments ? <RefreshCw className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
              {hasSegments ? 'Re-transcribir' : 'Transcribir audio'}
            </button>
          )}
        </div>
      </div>

      {segmentLines.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-14 text-center space-y-3"
          style={{ borderColor: BORDER }}>
          <Scissors className="w-8 h-8 mx-auto opacity-20" style={{ color: TXT }} />
          <p className="text-sm" style={{ color: MUTED }}>
            Sin transcripción. Haz clic en <strong style={{ color: TXT }}>Transcribir audio</strong> para analizar y dividir en planos.
          </p>
        </div>
      ) : (
        <>
          {isApproved && (
            <div className="flex items-center gap-2 text-sm font-medium" style={{ color: '#22c55e' }}>
              <CheckCircle className="w-4 h-4" />
              Planos aprobados — puedes continuar al guión visual
            </div>
          )}

          {/* Segment list */}
          <div className="rounded-2xl border overflow-hidden divide-y max-h-[520px] overflow-y-auto"
            style={{ borderColor: BORDER }}>
            {segmentLines.map((line, i) => (
              <div key={i} className="group flex items-start gap-2 px-4 py-2.5 transition-colors"
                style={{ borderBottom: i < segmentLines.length - 1 ? `1px solid ${BORDER}` : 'none' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(240,244,255,0.02)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                <span className="text-[10px] font-mono tabular-nums shrink-0 mt-1 w-28" style={{ color: 'rgba(240,244,255,0.2)' }}>
                  {segmentTimings[i]?.start.toFixed(1)}s → {segmentTimings[i]?.end.toFixed(1)}s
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
                {i < segmentLines.length - 1 && (
                  <button onClick={() => mergeLine(i)}
                    className="opacity-0 group-hover:opacity-100 text-[10px] px-2 py-0.5 rounded transition-all"
                    style={{ color: MUTED, background: 'rgba(240,244,255,0.05)' }}
                    title="Fusionar con siguiente">
                    ↕ unir
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Tips */}
          <p className="text-xs px-3 py-2 rounded-xl" style={{ background: 'rgba(240,244,255,0.03)', color: 'rgba(240,244,255,0.25)' }}>
            💡 <strong style={{ color: 'rgba(240,244,255,0.4)' }}>Enter</strong> = dividir ·{' '}
            <strong style={{ color: 'rgba(240,244,255,0.4)' }}>Backspace</strong> en línea vacía = fusionar ·{' '}
            <strong style={{ color: 'rgba(240,244,255,0.4)' }}>Ctrl+Z</strong> = deshacer
          </p>

          {/* Approve */}
          <button onClick={approveSegments} disabled={saving}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all hover:opacity-90 disabled:opacity-40"
            style={{ background: AC, color: '#fff' }}>
            <CheckCircle className="w-4 h-4" />
            {saving ? 'Guardando...' : `Aprobar ${segmentLines.length} planos y continuar al guión visual`}
          </button>
        </>
      )}
    </div>
  )
}
