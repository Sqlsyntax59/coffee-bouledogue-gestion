import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const type = searchParams.get('type') // invite, recovery, signup, etc.

  if (code) {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          },
        },
      }
    )

    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      // Invite flow → redirect to login with type=invite so user can set password
      if (type === 'invite') {
        return NextResponse.redirect(`${origin}/login?type=invite`)
      }
      // Recovery flow → redirect to login with type=recovery
      if (type === 'recovery') {
        return NextResponse.redirect(`${origin}/login?type=recovery`)
      }
      // Default → redirect to home (middleware will route to correct dashboard)
      return NextResponse.redirect(`${origin}/`)
    }

    console.error('Auth callback error:', error)
  }

  // Fallback → login with error
  return NextResponse.redirect(`${origin}/login`)
}
