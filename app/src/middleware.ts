import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

const PUBLIC_PREFIXES = ['/login', '/signup', '/auth']

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(toSet) {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          toSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  const pathname = request.nextUrl.pathname

  // '/' was previously matched via startsWith, which matches every path (all pathnames start
  // with '/') — that made isPublic unconditionally true and silently defeated the login
  // redirect below. Exact-match '/' instead.
  const isPublic = pathname === '/' || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))

  if (!user && !isPublic) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user) {
    // getUser() re-validates against Supabase on every request (not just a local JWT decode),
    // so flipping app_metadata.approved to false takes effect on the user's very next
    // navigation — no polling/heartbeat needed to enforce a revocation.
    const approved = user.app_metadata?.approved === true

    if (!approved && pathname !== '/pending') {
      return NextResponse.redirect(new URL('/pending', request.url))
    }
    if (approved && pathname === '/pending') {
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }
    if (pathname === '/login' || pathname === '/signup' || pathname === '/') {
      return NextResponse.redirect(new URL(approved ? '/dashboard' : '/pending', request.url))
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/).*)'],
}
