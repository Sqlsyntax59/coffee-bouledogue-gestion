import { NextRequest, NextResponse } from 'next/server'
import { adminClient, isUuid, requireAdmin, serverError } from '@/lib/adminApi'

export async function DELETE(request: NextRequest) {
  try {
    const guard = await requireAdmin(request)
    if (!guard.ok) return guard.response

    const { id } = (await request.json()) ?? {}
    if (!id) {
      return NextResponse.json({ error: 'ID du produit requis' }, { status: 400 })
    }
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'ID du produit invalide' }, { status: 400 })
    }

    // Refuse deletion when the product is referenced
    const { data: consignmentRefs, error: consignmentError } = await adminClient
      .from('consignment_items').select('id').eq('product_id', id).limit(1)
    if (consignmentError) {
      console.error('Consignment check error:', consignmentError)
      return NextResponse.json({ error: 'Erreur lors de la vérification des livraisons' }, { status: 500 })
    }
    if (consignmentRefs && consignmentRefs.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : produit utilisé dans des livraisons historiques' },
        { status: 400 }
      )
    }

    const { data: salesRefs, error: salesError } = await adminClient
      .from('sales_report_items').select('id').eq('product_id', id).limit(1)
    if (salesError) {
      console.error('Sales check error:', salesError)
      return NextResponse.json({ error: 'Erreur lors de la vérification des ventes' }, { status: 500 })
    }
    if (salesRefs && salesRefs.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : produit utilisé dans des rapports de ventes' },
        { status: 400 }
      )
    }

    const { data: stockData, error: stockError } = await adminClient
      .from('stock_movements').select('qty_delta').eq('product_id', id)
    if (stockError) {
      console.error('Stock check error:', stockError)
      return NextResponse.json({ error: 'Erreur lors de la vérification du stock' }, { status: 500 })
    }

    const totalStock = stockData?.reduce((sum, row) => sum + row.qty_delta, 0) || 0
    if (totalStock !== 0) {
      return NextResponse.json(
        { error: `Impossible de supprimer : ${totalStock} unité(s) en stock` },
        { status: 400 }
      )
    }

    const { error: deleteError } = await adminClient.from('products').delete().eq('id', id)
    if (deleteError) {
      console.error('Product deletion error:', deleteError)
      return NextResponse.json({ error: 'Erreur lors de la suppression du produit' }, { status: 500 })
    }

    return NextResponse.json({ success: true, message: 'Produit supprimé avec succès' })
  } catch (error) {
    console.error('Unexpected error:', error)
    return serverError()
  }
}
