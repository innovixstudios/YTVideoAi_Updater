import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/supabase/api-auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserStorageBytes } from '@/lib/storage'

export async function GET() {
  const { error } = await requireAdmin()
  if (error) return error

  const admin = createAdminClient()
  const { data: userList, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (listError) return NextResponse.json({ error: listError.message }, { status: 500 })

  // One row per (user, machine) — keep only the most recently seen device per user, since the
  // admin panel just wants "is this account being used right now", not a device inventory.
  const { data: devices } = await admin
    .from('user_devices')
    .select('user_id, last_seen_at')
    .order('last_seen_at', { ascending: false })
  const lastSeenByUser = new Map<string, string>()
  for (const d of devices ?? []) {
    if (!lastSeenByUser.has(d.user_id)) lastSeenByUser.set(d.user_id, d.last_seen_at)
  }

  const users = userList.users.map(u => ({
    id: u.id,
    email: u.email,
    role: (u.app_metadata?.role as string) ?? 'user',
    approved: u.app_metadata?.approved === true,
    features: (u.app_metadata?.features as Record<string, boolean>) ?? {},
    plan: (u.user_metadata?.plan as string) ?? 'free',
    storage_quota_mb: (u.user_metadata?.storage_quota_mb as number) ?? 500,
    used_bytes: getUserStorageBytes(u.id),
    last_seen_at: lastSeenByUser.get(u.id) ?? null,
    created_at: u.created_at,
  }))

  return NextResponse.json(users)
}

interface PatchBody {
  userId: string
  approved?: boolean
  role?: string
  features?: Record<string, boolean>
  plan?: string
  storage_quota_mb?: number
}

export async function PATCH(req: Request) {
  const { error } = await requireAdmin()
  if (error) return error

  const body = await req.json() as PatchBody
  if (!body.userId) return NextResponse.json({ error: 'userId requerido' }, { status: 400 })

  const admin = createAdminClient()

  // Fetch-then-merge instead of trusting updateUserById's own merge semantics for app_metadata
  // — features is a nested object, and a shallow merge at the top level would wipe out every
  // other feature flag whenever the admin toggles just one.
  const { data: current, error: getError } = await admin.auth.admin.getUserById(body.userId)
  if (getError || !current.user) {
    return NextResponse.json({ error: getError?.message ?? 'Usuario no encontrado' }, { status: 404 })
  }

  const app_metadata = {
    ...current.user.app_metadata,
    ...(body.approved !== undefined ? { approved: body.approved } : {}),
    ...(body.role !== undefined ? { role: body.role } : {}),
    ...(body.features !== undefined
      ? { features: { ...(current.user.app_metadata?.features as Record<string, boolean> ?? {}), ...body.features } }
      : {}),
  }
  const user_metadata = {
    ...current.user.user_metadata,
    ...(body.plan !== undefined ? { plan: body.plan } : {}),
    ...(body.storage_quota_mb !== undefined ? { storage_quota_mb: body.storage_quota_mb } : {}),
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(body.userId, { app_metadata, user_metadata })
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
