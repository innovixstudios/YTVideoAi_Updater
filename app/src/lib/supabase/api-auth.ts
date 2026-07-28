import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import type { User, SupabaseClient } from '@supabase/supabase-js'

async function getServerClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(toSet) {
          try { toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } catch {}
        },
      },
    }
  )
}

export async function requireUser(): Promise<
  { user: User; error: null } | { user: null; error: NextResponse }
> {
  const supabase = await getServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { user: null, error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  return { user, error: null }
}

/** Same as requireUser, but also returns the request-scoped Supabase client (bound to the
 *  caller's own session cookies) — needed when a route must call an RPC as that same user
 *  (e.g. auth.uid()-gated functions like register_device), not just read who they are. */
export async function requireUserWithClient(): Promise<
  { user: User; supabase: SupabaseClient; error: null } | { user: null; supabase: null; error: NextResponse }
> {
  const supabase = await getServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { user: null, supabase: null, error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  return { user, supabase, error: null }
}

/** Same as requireUser, but also requires role === 'admin'. Role lives in app_metadata (not
 *  user_metadata) specifically because app_metadata can only be written by the service-role
 *  client (see lib/supabase/admin.ts) — a regular user can never grant themselves admin via
 *  supabase.auth.updateUser(), which they could if this lived in user_metadata. */
export async function requireAdmin(): Promise<
  { user: User; error: null } | { user: null; error: NextResponse }
> {
  const { user, error } = await requireUser()
  if (error) return { user: null, error }
  if (user.app_metadata?.role !== 'admin') {
    return { user: null, error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { user, error: null }
}

/** Per-feature kill switch, set by an admin via /api/admin/users (app_metadata.features).
 *  Missing/undefined = enabled — only an explicit `false` blocks it, so approving a user
 *  doesn't require also whitelisting every feature by hand. */
export function hasFeature(user: User, key: string): boolean {
  const features = user.app_metadata?.features as Record<string, boolean> | undefined
  return features?.[key] !== false
}
