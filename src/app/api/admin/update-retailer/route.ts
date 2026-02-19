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

export async function PATCH(request: NextRequest) {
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
    const {
      id,
      name,
      address,
      phone,
      is_active
    }: {
      id: string
      name?: string
      address?: string | null
      phone?: string | null
      is_active?: boolean
    } = body

    if (!id) {
      return NextResponse.json(
        { error: 'ID du retailer requis' },
        { status: 400 }
      )
    }

    // 5. Préparer les données à mettre à jour
    const updateData: any = {}
    if (name !== undefined) updateData.name = name
    if (address !== undefined) updateData.address = address
    if (phone !== undefined) updateData.phone = phone
    if (is_active !== undefined) updateData.is_active = is_active

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: 'Aucune donnée à mettre à jour' },
        { status: 400 }
      )
    }

    // 6. Mettre à jour le retailer
    const { data: updatedRetailer, error: updateError } = await adminClient
      .from('retailers')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (updateError) {
      console.error('Retailer update error:', updateError)
      return NextResponse.json(
        { error: 'Erreur lors de la mise à jour du retailer' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      retailer: updatedRetailer
    })

  } catch (error: any) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Erreur serveur inattendue: ' + error.message },
      { status: 500 }
    )
  }
}
