import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh session — MUST be called before any auth check
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // Unauthenticated users trying to access protected routes → redirect to /login
  if (!user && (pathname.startsWith('/supplier') || pathname.startsWith('/retailer'))) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Role-based route protection (server-side)
  if (user && (pathname.startsWith('/supplier') || pathname.startsWith('/retailer'))) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('user_id', user.id)
      .single()

    const role = profile?.role

    if (pathname.startsWith('/supplier') && role !== 'admin') {
      const url = request.nextUrl.clone()
      url.pathname = role === 'retailer' ? '/retailer/stock' : '/login'
      return NextResponse.redirect(url)
    }

    if (pathname.startsWith('/retailer') && role !== 'retailer') {
      const url = request.nextUrl.clone()
      url.pathname = role === 'admin' ? '/supplier' : '/login'
      return NextResponse.redirect(url)
    }
  }

  // Authenticated users on /login → redirect to appropriate dashboard
  // Skip redirect if URL has hash-related params (invite/recovery flow)
  const hasAuthCode = request.nextUrl.searchParams.has('code') || request.nextUrl.searchParams.has('type')
  if (user && pathname === '/login' && !hasAuthCode) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('user_id', user.id)
      .single()

    // Only redirect users with a known role. An authenticated user without a
    // valid profile must be able to reach /login, otherwise the
    // /retailer -> /login -> /retailer/stock chain loops forever.
    if (profile?.role === 'admin' || profile?.role === 'retailer') {
      const url = request.nextUrl.clone()
      url.pathname = profile.role === 'admin' ? '/supplier' : '/retailer/stock'
      return NextResponse.redirect(url)
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    // Match all routes except static files and Next.js internals
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp3)$).*)',
  ],
}
