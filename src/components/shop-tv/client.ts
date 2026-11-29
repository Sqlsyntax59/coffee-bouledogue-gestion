'use client'

import { supabase } from '@/lib/supabaseClient'
import type { Category, Layout, Section, Theme } from '@/lib/shopTv/layout'

/** Appels navigateur -> routes /api/shop-tv/* (session Supabase en Bearer, comme /api/admin/*). Aucun secret VPS ici. */

export type TvConfig = {
  phase: 'isolated' | 'production'
  menuUrl: string | null
  draftUrl: string | null
  origin: string | null
  sheetsUrl: string | null
}

export type ShopTvState = {
  config: TvConfig
  api: { reachable: boolean; problems: string[]; checkedAt: string }
  categories: Category[]
  published: Layout | null
  draft: Layout | null
  draftRevision: string | null
}

export type WriteResult = { published?: Layout | null; draft: Layout | null; draftRevision: string | null }

export type ApiError = { status: number; error: string; code?: string; details?: string[]; detail?: string; remote?: Layout | null; remoteRevision?: string | null }

export type ApiResult<T> = { ok: true; data: T } | { ok: false; err: ApiError }

const CLIENT_TIMEOUT_MS = 30_000

async function call<T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown }): Promise<ApiResult<T>> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return { ok: false, err: { status: 401, error: 'Session expirée - Veuillez vous reconnecter' } }
  let res: Response
  try {
    res = await fetch(path, {
      method: init?.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
    })
  } catch (e) {
    const timeout = (e as { name?: string })?.name === 'TimeoutError'
    return { ok: false, err: { status: 0, error: timeout ? 'Le serveur ne répond pas (délai dépassé)' : 'Connexion au serveur impossible' } }
  }
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    const e = (json ?? {}) as Partial<ApiError>
    return { ok: false, err: { ...e, status: res.status, error: e.error || `Erreur HTTP ${res.status}` } }
  }
  return { ok: true, data: json as T }
}

export const shopTvApi = {
  state: () => call<ShopTvState>('/api/shop-tv/state'),
  saveDraft: (sections: Section[], theme: Theme | null, baseRevision: string | null, force = false) =>
    call<WriteResult>('/api/shop-tv/draft', { method: 'POST', body: { sections, theme, baseRevision, force } }),
  publish: (sections: Section[], theme: Theme | null, baseRevision: string | null, force = false) =>
    call<WriteResult>('/api/shop-tv/publish', { method: 'POST', body: { sections, theme, baseRevision, force } }),
  restore: () => call<WriteResult>('/api/shop-tv/restore', { method: 'POST', body: { confirm: 'restore' } }),
}

export function describeError(err: ApiError): string {
  const extra = err.details?.length ? ` — ${err.details.slice(0, 3).join(' ; ')}` : err.detail ? ` — ${err.detail}` : ''
  return `${err.error}${extra}`
}
