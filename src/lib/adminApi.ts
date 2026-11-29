import { NextRequest, NextResponse } from 'next/server'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { isRateLimited } from '@/lib/rateLimiter'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables')
}

// Service-role client: bypasses RLS. Server-side only, never import from client code.
export const adminClient: SupabaseClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
})

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

export function isEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && EMAIL_RE.test(value)
}

type AdminCheck =
  | { ok: true; user: User }
  | { ok: false; response: NextResponse }

/**
 * Shared guard for /api/admin/* routes: rate limit, Bearer token -> user, role = admin.
 * Behaviour (status codes and messages) matches the checks previously duplicated per route.
 */
export async function requireAdmin(request: NextRequest): Promise<AdminCheck> {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (isRateLimited(ip)) {
    return { ok: false, response: NextResponse.json({ error: 'Trop de requêtes — réessayez dans 1 minute' }, { status: 429 }) }
  }

  return verifyAdmin(request)
}

/**
 * Vérification Bearer token -> utilisateur -> rôle admin, sans limitation de débit
 * (pour les routes qui appliquent leur propre limite, ex. /api/shop-tv/*).
 */
export async function verifyAdmin(request: NextRequest): Promise<AdminCheck> {
  const authHeader = request.headers.get('Authorization')
  const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null
  if (!accessToken) {
    return { ok: false, response: NextResponse.json({ error: 'Non authentifié - Token manquant' }, { status: 401 }) }
  }

  const { data: { user }, error: userError } = await adminClient.auth.getUser(accessToken)
  if (userError || !user) {
    return { ok: false, response: NextResponse.json({ error: 'Session invalide - Veuillez vous reconnecter' }, { status: 401 }) }
  }

  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('role')
    .eq('user_id', user.id)
    .single()

  if (profileError || profile?.role !== 'admin') {
    return { ok: false, response: NextResponse.json({ error: 'Accès refusé - Admin uniquement' }, { status: 403 }) }
  }

  return { ok: true, user }
}

export function serverError() {
  return NextResponse.json({ error: 'Erreur serveur inattendue' }, { status: 500 })
}
