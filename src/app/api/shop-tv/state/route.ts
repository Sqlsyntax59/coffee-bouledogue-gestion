import { NextRequest, NextResponse } from 'next/server'
import { guardShopTv, noStore } from '@/lib/shopTv/guard'
import { tvConfig, upstream } from '@/lib/shopTv/server'
import { parseCategories, parseLayout, revisionOf } from '@/lib/shopTv/layout'

/**
 * GET /api/shop-tv/state — état initial de l'éditeur : configuration de la prévisualisation,
 * catégories, disposition publiée, brouillon VPS et disponibilité de l'API.
 */
export async function GET(request: NextRequest) {
  const guard = await guardShopTv(request, 'read')
  if (!guard.ok) return guard.response

  const [cats, pub, draft] = await Promise.all([
    upstream({ method: 'GET', path: '/categories', auth: false }),
    upstream({ method: 'GET', path: '/layout/published', auth: false }),
    upstream({ method: 'GET', path: '/layout/draft', auth: true }),
  ])

  const categories = cats.ok ? parseCategories(cats.data) : null
  const published = pub.ok ? parseLayout(pub.data) : null
  // Un brouillon absent (404) n'est pas une panne
  const draftMissing = !draft.ok && draft.kind === 'http' && draft.status === 404
  const draftLayout = draft.ok ? parseLayout(draft.data) : null

  const problems: string[] = []
  if (!cats.ok) problems.push(`Catégories : ${cats.message}`)
  else if (!categories) problems.push('Catégories : format inattendu')
  if (!pub.ok) problems.push(`Disposition publiée : ${pub.message}`)
  else if (!published) problems.push('Disposition publiée : format inattendu')
  if (!draft.ok && !draftMissing) problems.push(`Brouillon : ${draft.message}`)
  else if (draft.ok && !draftLayout) problems.push('Brouillon : format inattendu')

  return NextResponse.json(
    {
      config: tvConfig(),
      api: { reachable: cats.ok || pub.ok || draft.ok || draftMissing, problems, checkedAt: new Date().toISOString() },
      categories: categories ?? [],
      published,
      draft: draftLayout,
      draftRevision: revisionOf(draftLayout),
    },
    noStore
  )
}
