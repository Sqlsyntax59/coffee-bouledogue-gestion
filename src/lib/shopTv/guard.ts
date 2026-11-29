// Serveur uniquement : garde commune des routes /api/shop-tv/*.
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdmin } from '@/lib/adminApi'
import { tooMany } from './server'

const num = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d)
// Par utilisateur et par minute ; surchargeables (tests) via SHOP_TV_RATE_READ / SHOP_TV_RATE_WRITE
const LIMITS = {
  read: num(process.env.SHOP_TV_RATE_READ, 60),
  write: num(process.env.SHOP_TV_RATE_WRITE, 20),
}

/** Session Supabase (Bearer) + rôle fournisseur (admin) vérifiés côté serveur, puis limite de débit par utilisateur. */
export async function guardShopTv(request: NextRequest, kind: keyof typeof LIMITS) {
  const check = await verifyAdmin(request)
  if (!check.ok) return check
  if (tooMany(`${kind}:${check.user.id}`, LIMITS[kind])) {
    return { ok: false as const, response: NextResponse.json({ error: 'Trop de requêtes — réessayez dans 1 minute' }, { status: 429 }) }
  }
  return check
}

export const noStore = { headers: { 'Cache-Control': 'no-store' } }
