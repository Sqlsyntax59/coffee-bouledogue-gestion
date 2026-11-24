import { NextRequest, NextResponse } from 'next/server'
import { adminClient, isUuid, requireAdmin, serverError } from '@/lib/adminApi'

// Messages for the business-rule refusals raised by delete_retailer_if_empty()
const REFUSALS: Record<string, string> = {
  HAS_CONSIGNMENTS: 'Impossible de supprimer : ce retailer a des livraisons associées',
  HAS_STOCK_MOVEMENTS: 'Impossible de supprimer : ce retailer a des mouvements de stock',
  HAS_SALES_REPORTS: 'Impossible de supprimer : ce retailer a des rapports de ventes',
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await requireAdmin(request)
    if (!guard.ok) return guard.response

    const { id } = (await request.json()) ?? {}
    if (!id) {
      return NextResponse.json({ error: 'ID du retailer requis' }, { status: 400 })
    }
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'ID du retailer invalide' }, { status: 400 })
    }

    // One transaction: re-check business data, delete profile + retailer.
    // Returns the linked Auth user id (if any).
    const { data: linkedUserId, error } = await adminClient.rpc('delete_retailer_if_empty', {
      p_retailer_id: id,
    })

    if (error) {
      const marker = Object.keys(REFUSALS).find((m) => error.message?.includes(m))
      if (marker) {
        return NextResponse.json({ error: REFUSALS[marker] }, { status: 400 })
      }
      if (error.message?.includes('RETAILER_NOT_FOUND')) {
        return NextResponse.json({ error: 'Retailer introuvable' }, { status: 404 })
      }
      console.error('Retailer deletion error:', error)
      return NextResponse.json({ error: 'Erreur lors de la suppression' }, { status: 500 })
    }

    // Auth user removed last: a failure here leaves a harmless orphan Auth user
    // (no profile, no access), never a retailer without access.
    if (linkedUserId) {
      const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(linkedUserId)
      if (authDeleteError) {
        console.error('Auth user cleanup failed (orphan Auth user):', linkedUserId, authDeleteError.message)
      }
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Unexpected error:', error)
    return serverError()
  }
}
