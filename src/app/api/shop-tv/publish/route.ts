import { NextRequest, NextResponse } from 'next/server'
import { guardShopTv, noStore } from '@/lib/shopTv/guard'
import { readJson, upstream, upstreamFailure, withWriteLock } from '@/lib/shopTv/server'
import { parseWriteBody, saveDraft } from '@/lib/shopTv/actions'
import { parseLayout, sameLayout } from '@/lib/shopTv/layout'

/**
 * POST /api/shop-tv/publish — publication explicite :
 * 1. valider la disposition, 2. enregistrer le brouillon, 3. vérifier l'enregistrement,
 * 4. appeler /layout/publish, 5. relire la disposition publiée, 6. confirmer la correspondance.
 */
export async function POST(request: NextRequest) {
  const guard = await guardShopTv(request, 'write')
  if (!guard.ok) return guard.response

  const json = await readJson(request)
  if (!json.ok) return json.response
  const body = parseWriteBody(json.body)
  if (!body.ok) return body.response

  const result = await withWriteLock(async () => {
    const saved = await saveDraft(body.sections, body.baseRevision, body.force)
    if (!saved.ok) return saved.response

    const p = await upstream({ method: 'POST', path: '/layout/publish', auth: true })
    if (!p.ok) return upstreamFailure(p)

    const r = await upstream({ method: 'GET', path: '/layout/published', auth: false })
    if (!r.ok) return upstreamFailure(r)
    const published = parseLayout(r.data)
    if (!published || !sameLayout(published.sections, body.sections)) {
      return NextResponse.json(
        { error: 'Publication effectuée mais la disposition relue diffère de celle envoyée', code: 'publish_mismatch', published },
        { status: 502 }
      )
    }
    return NextResponse.json({ published, draft: saved.draft, draftRevision: saved.revision }, noStore)
  })

  return result ?? NextResponse.json({ error: 'Une autre écriture est en cours, réessayez dans un instant', code: 'busy' }, { status: 423 })
}
