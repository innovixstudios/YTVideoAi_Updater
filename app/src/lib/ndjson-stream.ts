'use client'

// Reads a newline-delimited JSON streaming Response body (used by the native ffmpeg export
// routes to report real-time render progress) and calls onEvent for each parsed line.
export async function consumeNdjsonStream(res: Response, onEvent: (obj: Record<string, unknown>) => void): Promise<void> {
  if (!res.body) throw new Error('Respuesta sin body')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      try { onEvent(JSON.parse(line)) } catch { /* skip malformed line */ }
    }
  }
  if (buffer.trim()) {
    try { onEvent(JSON.parse(buffer)) } catch { /* skip */ }
  }
}
