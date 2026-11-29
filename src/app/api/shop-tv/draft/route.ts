import { NextRequest, NextResponse } from 'next/server'
import { guardShopTv, noStore } from '@/lib/shopTv/guard'
import { readJson } from '@/lib/shopTv/server'
import { parseWriteBody, saveDraft } from '@/lib/shopTv/actions'

/** POST /api/shop-tv/draft — enregistre le brouillon sur le VPS (n'affecte jamais la disposition publiée). */
export async function POST(request: NextRequest) {
  const guard = await guardShopTv(request, 'write')
  if (!guard.ok) return guard.response

  const json = await readJson(request)
  if (!json.ok) return json.response
  const body = parseWriteBody(json.body)
  if (!body.ok) return body.response

  const saved = await saveDraft(body.sections, body.theme, body.baseRevision, body.force)
  if (!saved.ok) return saved.response
  return NextResponse.json({ draft: saved.draft, draftRevision: saved.revision }, noStore)
}
