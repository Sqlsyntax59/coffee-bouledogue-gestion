import { NextRequest, NextResponse } from 'next/server'
import { guardShopTv, noStore } from '@/lib/shopTv/guard'
import { readJson, upstream, upstreamFailure, withWriteLock } from '@/lib/shopTv/server'
import { readDraft } from '@/lib/shopTv/actions'
import { parseLayout, revisionOf } from '@/lib/shopTv/layout'

/**
 * POST /api/shop-tv/restore — restaure layout.default.json sur le brouillon ET la disposition publiée.
 * Exige { "confirm": "restore" } : la confirmation explicite est vérifiée côté serveur aussi.
 */
export async function POST(request: NextRequest) {
  const guard = await guardShopTv(request, 'write')
  if (!guard.ok) return guard.response

  const json = await readJson(request)
  if (!json.ok) return json.response
  if ((json.body as { confirm?: unknown } | null)?.confirm !== 'restore') {
    return NextResponse.json({ error: 'Confirmation explicite requise' }, { status: 400 })
  }

  const result = await withWriteLock(async () => {
    const r = await upstream({ method: 'POST', path: '/layout/restore', auth: true })
    if (!r.ok) return upstreamFailure(r)
    const [pub, draft] = await Promise.all([upstream({ method: 'GET', path: '/layout/published', auth: false }), readDraft()])
    if (!pub.ok) return upstreamFailure(pub)
    if (!draft.ok) return draft.response
    return NextResponse.json(
      { published: parseLayout(pub.data), draft: draft.draft, draftRevision: revisionOf(draft.draft) },
      noStore
    )
  })

  return result ?? NextResponse.json({ error: 'Une autre écriture est en cours, réessayez dans un instant', code: 'busy' }, { status: 423 })
}
