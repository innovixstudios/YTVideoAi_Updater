export interface TranscriptSegment {
  text: string
  start: number
  end: number
}

// Maps real transcript segments onto the shot list, producing each shot's inicioSeg/finSeg.
export function alignSegmentsToShots(
  segments: TranscriptSegment[],
  shots: Array<{ index: number }>
): Array<{ index: number; inicioSeg: number; finSeg: number }> {
  if (segments.length === 0 || shots.length === 0) return []

  if (segments.length >= shots.length) {
    return shots.map((shot, i) => {
      const seg = segments[Math.min(i, segments.length - 1)]
      return { index: shot.index, inicioSeg: seg.start, finSeg: seg.end }
    })
  }

  // Fewer real segments than shots: interpolating each shot's inicioSeg and finSeg
  // independently (old approach) can make consecutive shots overlap once segment lengths
  // are uneven (e.g. one 40s segment next to several 3s ones). Instead, derive a single
  // monotonically increasing sequence of cut points from one continuous timeline (segment
  // starts+ends interleaved, already chronological) and give each shot the SAME cut point
  // as its neighbor's boundary — overlap becomes structurally impossible.
  const anchors: number[] = []
  for (const seg of segments) { anchors.push(seg.start, seg.end) }

  function cutPointAt(ratio: number): number {
    const pos = ratio * (anchors.length - 1)
    const i0 = Math.floor(pos)
    const i1 = Math.min(i0 + 1, anchors.length - 1)
    const t = pos - i0
    return Math.round((anchors[i0] + (anchors[i1] - anchors[i0]) * t) * 10) / 10
  }

  const cuts = Array.from({ length: shots.length + 1 }, (_, i) => cutPointAt(i / shots.length))

  return shots.map((shot, i) => ({
    index: shot.index,
    inicioSeg: cuts[i],
    finSeg: cuts[i + 1],
  }))
}
