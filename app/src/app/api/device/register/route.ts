import { NextResponse } from 'next/server'
import { requireUserWithClient } from '@/lib/supabase/api-auth'

const MAX_DEVICES = 2

// Registers this machine against the logged-in user's own account — replaces the old
// separate serial-key system. Runs register_device (security definer, keyed off auth.uid()
// from the caller's own session) so the per-account device cap is enforced server-side.
export async function POST(req: Request) {
  const { user, supabase, error } = await requireUserWithClient()
  if (error) return error

  const { machineId } = await req.json() as { machineId?: string }
  if (!machineId) return NextResponse.json({ error: 'machineId requerido' }, { status: 400 })

  const { data, error: rpcError } = await supabase.rpc('register_device', {
    p_machine_id: machineId, p_max_devices: MAX_DEVICES,
  })
  if (rpcError) return NextResponse.json({ ok: false, error: rpcError.message }, { status: 500 })
  if (!data.ok) return NextResponse.json({ ok: false, error: data.error }, { status: 403 })

  return NextResponse.json({ ok: true, userId: user.id })
}
