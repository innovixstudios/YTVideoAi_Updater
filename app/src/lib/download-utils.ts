import fs from 'fs'

/** Node's fetch (undici) wraps the actual failure reason (DNS, TLS, ECONNRESET, timeout...) in
 *  `error.cause` and leaves `error.message` as a near-useless "fetch failed" — reporting just
 *  the message on a download failure hides exactly the detail needed to tell "no internet",
 *  "corporate proxy/SSL inspection", and "site is down" apart. Walks the cause chain instead of
 *  just the top message. */
export function describeError(e: unknown): string {
  if (!(e instanceof Error)) return String(e)
  const parts = [e.message]
  let cause = (e as Error & { cause?: unknown }).cause
  let depth = 0
  while (cause && depth < 5) {
    if (cause instanceof Error) {
      parts.push(cause.message)
      cause = (cause as Error & { cause?: unknown }).cause
    } else {
      parts.push(String(cause))
      cause = undefined
    }
    depth++
  }
  return parts.filter(Boolean).join(' — causado por: ')
}

/** Streams a URL straight to disk, reporting progress (0-100, or -1 if the server didn't send
 *  a content-length) via onProgress. Used for downloadable local TTS voice archives. */
export async function downloadFileWithProgress(
  url: string,
  destPath: string,
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void
): Promise<void> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`Descarga falló (${res.status}): ${url}`)

  const total = Number(res.headers.get('content-length') ?? 0)
  let loaded = 0

  const reader = res.body.getReader()
  const out = fs.createWriteStream(destPath)
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      loaded += value.byteLength
      // fetch's response body chunks (undici) are Uint8Arrays backed by "external" memory —
      // Electron's patched fs (for asar support) rejects writing those directly with "External
      // buffers are not allowed", even though plain Node has no issue with it (why this only
      // ever surfaced in the packaged app, never in dev/CLI testing). Copying into a fresh,
      // normally-allocated Buffer before writing sidesteps that restriction entirely.
      await new Promise<void>((resolve, reject) => {
        out.write(Buffer.from(value), err => (err ? reject(err) : resolve()))
      })
      if (onProgress) onProgress(total ? Math.round((loaded / total) * 100) : -1, loaded, total)
    }
  } finally {
    await new Promise<void>(resolve => out.end(resolve))
  }
}
