import { NextRequest, NextResponse } from 'next/server'
import { adminClient, isUuid, requireAdmin, serverError } from '@/lib/adminApi'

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

    // Refuse deletion when business data exists
    const { data: consignments } = await adminClient
      .from('consignments').select('id').eq('retailer_id', id).limit(1)
    if (consignments && consignments.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : ce retailer a des livraisons associées' },
        { status: 400 }
      )
    }

    const { data: movements } = await adminClient
      .from('stock_movements').select('id').eq('retailer_id', id).limit(1)
    if (movements && movements.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : ce retailer a des mouvements de stock' },
        { status: 400 }
      )
    }

    const { data: reports } = await adminClient
      .from('sales_reports').select('id').eq('retailer_id', id).limit(1)
    if (reports && reports.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : ce retailer a des rapports de ventes' },
        { status: 400 }
      )
    }

    // Remove linked profile + auth user, then the retailer
    const { data: linkedProfile } = await adminClient
      .from('profiles')
      .select('user_id')
      .eq('retailer_id', id)
      .eq('role', 'retailer')
      .maybeSingle()

    if (linkedProfile?.user_id) {
      await adminClient.from('profiles').delete().eq('user_id', linkedProfile.user_id)
      await adminClient.auth.admin.deleteUser(linkedProfile.user_id)
    }

    const { error: deleteError } = await adminClient.from('retailers').delete().eq('id', id)
    if (deleteError) {
      console.error('Retailer deletion error:', deleteError)
      return NextResponse.json({ error: 'Erreur lors de la suppression' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Unexpected error:', error)
    return serverError()
  }
}
