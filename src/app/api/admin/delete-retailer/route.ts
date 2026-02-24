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
    // 1. Auth
    const authHeader = request.headers.get('Authorization')
    let accessToken: string | null = null
    if (authHeader && authHeader.startsWith('Bearer ')) {
      accessToken = authHeader.substring(7)
    }
    if (!accessToken) {
      return NextResponse.json({ error: 'Non authentifié - Token manquant' }, { status: 401 })
    }

    // 2. Vérifier user
    const { data: { user }, error: userError } = await adminClient.auth.getUser(accessToken)
    if (userError || !user) {
      return NextResponse.json({ error: 'Session invalide' }, { status: 401 })
    }

    // 3. Vérifier admin
    const { data: profile } = await adminClient
      .from('profiles')
      .select('role')
      .eq('user_id', user.id)
      .single()

    if (profile?.role !== 'admin') {
      return NextResponse.json({ error: 'Accès refusé - Admin uniquement' }, { status: 403 })
    }

    // 4. Parser body
    const { id }: { id: string } = await request.json()
    if (!id) {
      return NextResponse.json({ error: 'ID du retailer requis' }, { status: 400 })
    }

    // 5. Vérifier qu'il n'y a pas de consignments
    const { data: consignments } = await adminClient
      .from('consignments')
      .select('id')
      .eq('retailer_id', id)
      .limit(1)

    if (consignments && consignments.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : ce retailer a des livraisons associées' },
        { status: 400 }
      )
    }

    // 6. Vérifier qu'il n'y a pas de stock_movements
    const { data: movements } = await adminClient
      .from('stock_movements')
      .select('id')
      .eq('retailer_id', id)
      .limit(1)

    if (movements && movements.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : ce retailer a des mouvements de stock' },
        { status: 400 }
      )
    }

    // 7. Vérifier qu'il n'y a pas de sales_reports
    const { data: reports } = await adminClient
      .from('sales_reports')
      .select('id')
      .eq('retailer_id', id)
      .limit(1)

    if (reports && reports.length > 0) {
      return NextResponse.json(
        { error: 'Impossible de supprimer : ce retailer a des rapports de ventes' },
        { status: 400 }
      )
    }

    // 8. Trouver et supprimer le profil + auth user associé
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

    // 9. Supprimer le retailer
    const { error: deleteError } = await adminClient
      .from('retailers')
      .delete()
      .eq('id', id)

    if (deleteError) {
      console.error('Retailer deletion error:', deleteError)
      return NextResponse.json({ error: 'Erreur lors de la suppression' }, { status: 500 })
    }

    return NextResponse.json({ success: true })

  } catch (error: any) {
    console.error('Unexpected error:', error)
    return NextResponse.json({ error: 'Erreur serveur inattendue: ' + error.message }, { status: 500 })
  }
}
