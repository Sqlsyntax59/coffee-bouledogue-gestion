import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { isRateLimited } from '@/lib/rateLimiter'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables')
}

const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

export async function DELETE(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (isRateLimited(ip)) {
    return NextResponse.json({ error: 'Trop de requêtes — réessayez dans 1 minute' }, { status: 429 })
  }

  try {
    // 1. Vérifier authentification
    const authHeader = request.headers.get('Authorization')
    let accessToken: string | null = null

    if (authHeader && authHeader.startsWith('Bearer ')) {
      accessToken = authHeader.substring(7)
    }

    if (!accessToken) {
      return NextResponse.json(
        { error: 'Non authentifié - Token manquant' },
        { status: 401 }
      )
    }

    // 2. Vérifier le user
    const { data: { user }, error: userError } = await adminClient.auth.getUser(accessToken)

    if (userError || !user) {
      return NextResponse.json(
        { error: 'Session invalide' },
        { status: 401 }
      )
    }

    // 3. Vérifier le rôle admin
    const { data: profile, error: profileError } = await adminClient
      .from('profiles')
      .select('role')
      .eq('user_id', user.id)
      .single()

    if (profileError || profile?.role !== 'admin') {
      return NextResponse.json(
        { error: 'Accès refusé - Admin uniquement' },
        { status: 403 }
      )
    }

    // 4. Parser le body
    const body = await request.json()
    const { id }: { id: string } = body

    if (!id) {
      return NextResponse.json(
        { error: 'ID du produit requis' },
        { status: 400 }
      )
    }

    // 5. Vérifier les références dans consignment_items
    const { data: consignmentRefs, error: consignmentError } = await adminClient
      .from('consignment_items')
      .select('id')
      .eq('product_id', id)
      .limit(1)

    if (consignmentError) {
      console.error('Consignment check error:', consignmentError)
      return NextResponse.json(
        { error: 'Erreur lors de la vérification des livraisons' },
        { status: 500 }
      )
    }

    if (consignmentRefs && consignmentRefs.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : produit utilisé dans des livraisons historiques' },
        { status: 400 }
      )
    }

    // 6. Vérifier les références dans sales_report_items
    const { data: salesRefs, error: salesError } = await adminClient
      .from('sales_report_items')
      .select('id')
      .eq('product_id', id)
      .limit(1)

    if (salesError) {
      console.error('Sales check error:', salesError)
      return NextResponse.json(
        { error: 'Erreur lors de la vérification des ventes' },
        { status: 500 }
      )
    }

    if (salesRefs && salesRefs.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : produit utilisé dans des rapports de ventes' },
        { status: 400 }
      )
    }

    // 7. Vérifier s'il y a du stock restant
    const { data: stockData, error: stockError } = await adminClient
      .from('stock_movements')
      .select('qty_delta')
      .eq('product_id', id)

    if (stockError) {
      console.error('Stock check error:', stockError)
      return NextResponse.json(
        { error: 'Erreur lors de la vérification du stock' },
        { status: 500 }
      )
    }

    const totalStock = stockData?.reduce((sum, row) => sum + row.qty_delta, 0) || 0

    if (totalStock !== 0) {
      return NextResponse.json(
        { error: `Impossible de supprimer : ${totalStock} unité(s) en stock` },
        { status: 400 }
      )
    }

    // 8. Supprimer le produit
    const { error: deleteError } = await adminClient
      .from('products')
      .delete()
      .eq('id', id)

    if (deleteError) {
      console.error('Product deletion error:', deleteError)
      return NextResponse.json(
        { error: 'Erreur lors de la suppression du produit' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Produit supprimé avec succès'
    })

  } catch (error: any) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Erreur serveur inattendue: ' + error.message },
      { status: 500 }
    )
  }
}
