import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/supabase/api-auth'
import { getUserStorageBytes, getProjectDir, listProjects, getProjectStorageBytes } from '@/lib/storage'

const DEFAULT_QUOTA_BYTES = 500 * 1024 * 1024 // 500 MB default

export async function GET() {
  const { user, error } = await requireUser()
  if (error) return error

  const usedBytes = getUserStorageBytes(user.id)
  const quotaMb = (user.user_metadata?.storage_quota_mb as number) ?? 500
  const quotaBytes = quotaMb * 1024 * 1024

  const projects = listProjects(user.id).map(p => ({
    id: p.id,
    nombre: p.nombre,
    bytes: getProjectStorageBytes(user.id, p.id),
    actualizadoEn: p.actualizadoEn,
  }))

  return NextResponse.json({ usedBytes, quotaBytes, projects })
}
