import type { TranscriptSegment } from './transcript-align'

export const WHISPER_LANG: Record<string, string> = { es: 'spanish', en: 'english', pt: 'portuguese' }

interface WhisperChunk {
  text: string
  timestamp: [number, number]
}

// Convert word chunks to sentence segments. Chunk boundaries already mark real pauses
// (Whisper's own timestamp tokens), but merging purely on trailing punctuation can chain
// many chunks into one giant segment if the model doesn't predict punctuation for a long
// run of speech — cap how much a segment can grow so it always cuts on a real chunk
// boundary instead of drifting into a 30-40s blob. Shared by server (fallback) and
// browser (primary) Whisper paths so both produce identical segmentation.
export function mergeWhisperChunksToSegments(chunks: WhisperChunk[]): TranscriptSegment[] {
  const MAX_SEGMENT_DUR = 8
  const segments: TranscriptSegment[] = []
  let current: WhisperChunk[] = []

  function flush() {
    if (!current.length) return
    segments.push({
      text: current.map(c => c.text).join('').trim(),
      start: Math.round((current[0].timestamp[0] ?? 0) * 10) / 10,
      end: Math.round((current[current.length - 1].timestamp[1] ?? 0) * 10) / 10,
    })
    current = []
  }

  for (const chunk of chunks) {
    current.push(chunk)
    const accumDur = (chunk.timestamp[1] ?? 0) - (current[0].timestamp[0] ?? 0)
    if (/[.!?…,;]$/.test(chunk.text.trim()) || accumDur >= MAX_SEGMENT_DUR) flush()
  }
  flush()

  return segments
}
