// Zero-config bridge to a separate local program (VeoStudioControlador) that automates pasting
// prompts into Veo Studio and queuing them — same pattern as lib/external-tts.ts (fixed port,
// health check, no user config), just a different companion program with a different job.
//
// Contract the OTHER app must implement (plain HTTP, no auth, localhost only):
//   GET  /health              -> 200 {"status":"ok"} when ready (Veo Studio must be open too).
//   POST /generar             -> Video Generation, Text-to-Video tab.
//   POST /generar/character   -> Video Generation, Characters tab (modo drama, prompts with
//                                 @NombrePersonaje already registered in Veo Studio's own
//                                 "Character Consistency").
//   POST /generar/image       -> Image Generation, Text-to-Image tab (unused by Framely today).
//   Body (all three, JSON): { "carpeta"?: string, "prompts": string }
//     - prompts (required): the full, already-numbered text exactly as Veo Studio should see it
//       ("1. <prompt>\n\n2. <prompt>\n\n..."), pasted verbatim — never parsed/touched.
//     - carpeta (optional, applies to all three endpoints): absolute Windows path where Veo
//       Studio should save what it generates (clips or images, depending on the endpoint) — the
//       controller opens Browse on the relevant tab, types it into the folder dialog, confirms,
//       THEN pastes the prompts. Omit to leave Veo Studio's current folder as-is.
//   Response: 200 {"ok": true} once the paste+queue+play clicks are done (doesn't wait for
//   renders to finish); 4xx/5xx {"error": "..."} on failure (Veo Studio not open, button not
//   found, etc).
const VEO_AUTOMATION_PORT = 4878
const BASE = `http://127.0.0.1:${VEO_AUTOMATION_PORT}`

export type VeoAutomationEndpoint = 'generar' | 'generar/character' | 'generar/image'

export async function isVeoAutomationAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(800) })
    return res.ok
  } catch {
    return false
  }
}

export async function sendPromptsToVeo(
  prompts: string,
  opts?: { carpeta?: string; endpoint?: VeoAutomationEndpoint }
): Promise<void> {
  const endpoint = opts?.endpoint ?? 'generar'
  const res = await fetch(`${BASE}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(opts?.carpeta ? { carpeta: opts.carpeta } : {}), prompts }),
    signal: AbortSignal.timeout(60000),
  })
  if (!res.ok) {
    const d = await res.json().catch(() => ({}))
    throw new Error(d.error || 'El programa de automatización de Veo no pudo procesar el pedido')
  }
}
