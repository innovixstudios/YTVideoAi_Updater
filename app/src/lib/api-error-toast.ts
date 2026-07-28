'use client'
import { toast } from 'sonner'

// Detects which API-key section an error message is about (by keyword) and shows a toast with
// an action button that jumps straight to that section in Configuración → API Keys, instead of
// making the user hunt for it themselves.
const SECTION_MARKERS: [RegExp, string][] = [
  [/deepseek/i, 'deepseek-section'],
  [/elevenlabs/i, 'elevenlabs-section'],
  [/hugging\s?face/i, 'huggingface-section'],
  [/gemini/i, 'gemini-section'],
]

function matchSection(message: string): string | null {
  for (const [re, anchor] of SECTION_MARKERS) {
    if (re.test(message)) return anchor
  }
  return null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function apiErrorToast(message: string, options?: Record<string, any>) {
  const anchor = matchSection(message)
  if (!anchor) { toast.error(message, options); return }

  toast.error(message, {
    ...options,
    action: {
      label: 'Ir a Configuración',
      onClick: () => { window.location.href = `/configuracion/apis#${anchor}` },
    },
  })
}
