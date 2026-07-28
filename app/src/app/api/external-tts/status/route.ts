import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { isExternalTtsAvailable } from '@/lib/external-tts'

// Silent ping — the UI uses this to decide whether to even show the "Tu programa" voice option,
// so the user never has to configure anything: it just appears when the other app is running.
export async function GET() {
  const { error } = await requireUser()
  if (error) return error
  return NextResponse.json({ available: await isExternalTtsAvailable() })
}
