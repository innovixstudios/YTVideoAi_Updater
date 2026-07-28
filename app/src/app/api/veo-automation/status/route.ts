import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { isVeoAutomationAvailable } from '@/lib/veo-automation'

// Silent ping — the UI uses this to decide whether to even show "Enviar a Veo", so the user
// never has to configure anything: it just appears when the automation program is running.
export async function GET() {
  const { error } = await requireUser()
  if (error) return error
  return NextResponse.json({ available: await isVeoAutomationAvailable() })
}
