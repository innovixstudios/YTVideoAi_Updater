import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { isExternalTtsAvailable, listExternalVoices } from '@/lib/external-tts'

export async function GET() {
  const { error } = await requireUser()
  if (error) return error

  const externoDisponible = await isExternalTtsAvailable()
  const externoVoces = externoDisponible ? await listExternalVoices().catch(() => []) : []

  return NextResponse.json({
    externo: {
      // No install/download concept for this engine — it's just "is the other app running".
      available: externoDisponible,
      voices: externoVoces.map(v => ({ ...v, installed: true })),
    },
  })
}
