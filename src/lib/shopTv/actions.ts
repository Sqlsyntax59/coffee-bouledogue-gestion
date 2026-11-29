// Serveur uniquement : enchaînements brouillon / publication partagés par les routes.
import { NextResponse } from 'next/server'
import { isTheme, parseLayout, revisionOf, sameContent, validateSections, type Layout, type Section, type Theme } from './layout'
import { upstream, upstreamFailure } from './server'

export type WriteBody = { sections?: unknown; theme?: unknown; baseRevision?: unknown; force?: unknown }

export function parseWriteBody(body: unknown):
  | { ok: true; sections: Section[]; theme: Theme | null; baseRevision: string | null; force: boolean }
  | { ok: false; response: NextResponse } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, response: NextResponse.json({ error: 'Corps invalide' }, { status: 400 }) }
  }
  const b = body as WriteBody
  const v = validateSections(b.sections)
  if (!v.ok) return { ok: false, response: NextResponse.json({ error: 'Disposition invalide', details: v.errors }, { status: 422 }) }
  // Thème : absent ou null = fond habituel ; sinon une des valeurs du contrat
  if (b.theme !== undefined && b.theme !== null && !isTheme(b.theme)) {
    return { ok: false, response: NextResponse.json({ error: 'Thème inconnu', details: ['Thème inconnu'] }, { status: 422 }) }
  }
  if (b.baseRevision !== undefined && b.baseRevision !== null && (typeof b.baseRevision !== 'string' || b.baseRevision.length > 300)) {
    return { ok: false, response: NextResponse.json({ error: 'Révision invalide' }, { status: 400 }) }
  }
  if (b.force !== undefined && typeof b.force !== 'boolean') {
    return { ok: false, response: NextResponse.json({ error: 'Paramètre force invalide' }, { status: 400 }) }
  }
  return { ok: true, sections: v.sections, theme: (b.theme as Theme | null | undefined) ?? null, baseRevision: (b.baseRevision as string | null | undefined) ?? null, force: b.force === true }
}

export async function readDraft(): Promise<{ ok: true; draft: Layout | null } | { ok: false; response: NextResponse }> {
  const r = await upstream({ method: 'GET', path: '/layout/draft', auth: true })
  if (!r.ok) {
    if (r.kind === 'http' && r.status === 404) return { ok: true, draft: null }
    return { ok: false, response: upstreamFailure(r) }
  }
  return { ok: true, draft: parseLayout(r.data) }
}

/**
 * Enregistre le brouillon après détection de modification concurrente : si le brouillon distant
 * a changé depuis la révision connue du navigateur, 409 (sauf force=true).
 * Relit ensuite le brouillon pour vérifier que l'écriture est effective.
 */
export async function saveDraft(sections: Section[], theme: Theme | null, baseRevision: string | null, force: boolean) {
  const wanted = { sections, theme }
  const current = await readDraft()
  if (!current.ok) return current
  const currentRevision = revisionOf(current.draft)
  if (!force && currentRevision !== baseRevision && !sameContent(current.draft, wanted)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: 'Le brouillon a été modifié ailleurs depuis son chargement',
          code: 'draft_conflict',
          remote: current.draft,
          remoteRevision: currentRevision,
        },
        { status: 409 }
      ),
    }
  }

  const w = await upstream({ method: 'POST', path: '/layout/draft', auth: true, body: { sections, theme } })
  if (!w.ok) return { ok: false as const, response: upstreamFailure(w) }

  const after = await readDraft()
  if (!after.ok) return after
  if (!after.draft || !sameContent(after.draft, wanted)) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Le brouillon relu sur le VPS ne correspond pas à l'envoi", code: 'draft_mismatch' }, { status: 502 }),
    }
  }
  return { ok: true as const, draft: after.draft, revision: revisionOf(after.draft) }
}
