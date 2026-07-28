import { createClient } from '@supabase/supabase-js'

// Service-role client — bypasses RLS and can read/write auth.users directly (listUsers,
// updateUserById). Server-only: never import this from a 'use client' component or expose
// SUPABASE_SERVICE_ROLE_KEY to the browser. Used exclusively by /api/admin/* routes, which
// gate on requireAdmin() before ever touching this.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}
