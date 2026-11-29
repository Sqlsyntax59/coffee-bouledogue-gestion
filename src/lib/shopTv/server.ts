// Serveur uniquement : ne jamais importer ce module depuis un composant client.
import { NextResponse } from 'next/server'

/**
 * Accès serveur à l'API de disposition du VPS (COFFEE-TV-INTEGRATION.md §2-5).
 * - Chemins figés (aucun proxy générique) ; le token n'est lu qu'ici et n'est jamais
 *   journalisé, renvoyé au navigateur, ni placé dans une URL.
 * - Timeout systématique, erreurs réseau traduites en messages compréhensibles.
 */

export const UPSTREAM_TIMEOUT_MS = 8_000

type UpstreamPath = '/categories' | '/layout/published' | '/layout/draft' | '/layout/publish' | '/layout/restore'
type Call = { method: 'GET' | 'POST'; path: UpstreamPath; auth: boolean; body?: unknown }

export type UpstreamResult =
  | { ok: true; status: number; data: unknown }
  | { ok: false; status: number; kind: 'config' | 'timeout' | 'network' | 'http' | 'invalid'; message: string; detail?: string }

const isLoopback = (u: URL) => u.hostname === '127.0.0.1' || u.hostname === 'localhost'

/** HTTPS obligatoire ; HTTP toléré uniquement vers la boucle locale hors production (mocks de test). */
function safeUrl(raw: string | undefined): URL | null {
  if (!raw) return null
  try {
    const u = new URL(raw)
    if (u.username || u.password) return null
    if (u.protocol === 'https:') return u
    if (u.protocol === 'http:' && isLoopback(u) && process.env.NODE_ENV !== 'production') return u
    return null
  } catch {
    return null
  }
}

function apiBase(): URL | null {
  const u = safeUrl(process.env.COFFEE_API_BASE_URL)
  if (!u) return null
  u.pathname = u.pathname.replace(/\/+$/, '')
  u.search = ''
  u.hash = ''
  return u
}

export async function upstream({ method, path, auth, body }: Call): Promise<UpstreamResult> {
  const base = apiBase()
  const token = process.env.COFFEE_API_TOKEN
  if (!base) return { ok: false, status: 503, kind: 'config', message: 'API de disposition non configurée (COFFEE_API_BASE_URL)' }
  if (auth && !token) return { ok: false, status: 503, kind: 'config', message: 'API de disposition non configurée (jeton serveur absent)' }

  const url = `${base.origin}${base.pathname}${path}`
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (auth) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
  } catch (e) {
    const name = (e as { name?: string })?.name
    if (name === 'TimeoutError' || name === 'AbortError') {
      return { ok: false, status: 504, kind: 'timeout', message: "L'API de disposition ne répond pas (délai dépassé)" }
    }
    return { ok: false, status: 502, kind: 'network', message: "L'API de disposition est injoignable" }
  }

  const text = await res.text().catch(() => '')
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      if (res.ok) return { ok: false, status: 502, kind: 'invalid', message: "Réponse illisible de l'API de disposition" }
    }
  }
  if (res.ok) return { ok: true, status: res.status, data }

  const upstreamError =
    data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
      ? String((data as { error: string }).error).slice(0, 300)
      : undefined
  return { ok: false, status: res.status, kind: 'http', message: messageFor(res.status), detail: upstreamError }
}

function messageFor(status: number): string {
  switch (status) {
    case 400: return 'Requête refusée par le VPS (corps invalide)'
    case 401: return 'Le VPS a refusé le jeton serveur (configuration à vérifier)'
    case 404: return 'Ressource introuvable sur le VPS'
    case 409: return 'Aucun brouillon à publier sur le VPS'
    case 422: return 'Disposition refusée par le VPS'
    case 500: return 'Erreur interne du VPS'
    default: return `Erreur de l'API de disposition (HTTP ${status})`
  }
}

/** Réponse JSON vers le navigateur. Les 401 amont deviennent 502 : ce n'est pas la session de l'utilisateur qui est en cause. */
export function upstreamFailure(r: Extract<UpstreamResult, { ok: false }>) {
  const status = r.kind === 'http' ? (r.status === 401 ? 502 : r.status >= 500 ? 502 : r.status) : r.status
  return NextResponse.json({ error: r.message, detail: r.detail, code: `upstream_${r.kind}` }, { status })
}

// ---------------------------------------------------------------------------
// Configuration de la prévisualisation (§16 / mission §7)
// ---------------------------------------------------------------------------

export type TvPhase = 'isolated' | 'production'

const ISOLATED_PREVIEW_URL = 'https://84.247.132.193/coffee-preview/'

/**
 * COFFEE_TV_PHASE=isolated (défaut) : iframe sur /coffee-preview/ (environnement de démonstration).
 * COFFEE_TV_PHASE=production : iframe sur COFFEE_MENU_URL, à activer uniquement après la promotion
 * de index.new.html par Hermes. COFFEE_TV_PREVIEW_URL permet de surcharger l'URL (tests locaux).
 */
export function tvConfig() {
  const phase: TvPhase = process.env.COFFEE_TV_PHASE === 'production' ? 'production' : 'isolated'
  const raw = process.env.COFFEE_TV_PREVIEW_URL || (phase === 'production' ? process.env.COFFEE_MENU_URL : ISOLATED_PREVIEW_URL)
  const u = safeUrl(raw)
  const sheets = safeUrl(process.env.COFFEE_SHEETS_URL)
  const sheetsUrl = sheets && sheets.protocol === 'https:' && sheets.hostname === 'docs.google.com' ? sheets.toString() : null
  if (!u) return { phase, menuUrl: null, draftUrl: null, origin: null, sheetsUrl }
  u.hash = ''
  const draft = new URL(u.toString())
  draft.searchParams.set('draft', '1')
  const menu = new URL(u.toString())
  menu.searchParams.delete('draft')
  return { phase, menuUrl: menu.toString(), draftUrl: draft.toString(), origin: u.origin, sheetsUrl }
}

// ---------------------------------------------------------------------------
// Limitation de débit dédiée (le limiteur /api/admin, 5 req/min, est trop strict pour un éditeur)
// ---------------------------------------------------------------------------

const buckets = new Map<string, { count: number; resetAt: number }>()

export function tooMany(key: string, max: number, windowMs = 60_000): boolean {
  const now = Date.now()
  if (buckets.size > 5_000) for (const [k, v] of buckets) if (now > v.resetAt) buckets.delete(k)
  const e = buckets.get(key)
  if (!e || now > e.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return false
  }
  e.count++
  return e.count > max
}

/** Verrou d'instance : empêche deux publications / restaurations simultanées depuis la même instance serveur. */
let writeLock = false
export async function withWriteLock<T>(fn: () => Promise<T>): Promise<T | null> {
  if (writeLock) return null
  writeLock = true
  try {
    return await fn()
  } finally {
    writeLock = false
  }
}

export async function readJson(request: Request, maxBytes = 200_000): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const type = request.headers.get('content-type') || ''
  if (!type.includes('application/json')) {
    return { ok: false, response: NextResponse.json({ error: 'Corps JSON attendu' }, { status: 415 }) }
  }
  const text = await request.text()
  if (text.length > maxBytes) return { ok: false, response: NextResponse.json({ error: 'Corps trop volumineux' }, { status: 413 }) }
  try {
    return { ok: true, body: text ? JSON.parse(text) : {} }
  } catch {
    return { ok: false, response: NextResponse.json({ error: 'JSON invalide' }, { status: 400 }) }
  }
}
