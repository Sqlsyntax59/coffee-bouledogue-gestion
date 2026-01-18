import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables')
}

// Admin client avec service role
const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

export async function POST(request: NextRequest) {
  try {
    // 1. Récupérer le token depuis le header Authorization
    const authHeader = request.headers.get('Authorization')
    let accessToken: string | null = null

    if (authHeader && authHeader.startsWith('Bearer ')) {
      accessToken = authHeader.substring(7) // Retirer "Bearer "
    }

    if (!accessToken) {
      return NextResponse.json(
        { error: 'Non authentifié - Token manquant' },
        { status: 401 }
      )
    }

    // 2. Vérifier le user avec le token
    const { data: { user }, error: userError } = await adminClient.auth.getUser(accessToken)

    if (userError || !user) {
      console.error('Auth error:', userError)
      return NextResponse.json(
        { error: 'Session invalide - Veuillez vous reconnecter' },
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
      retailer,
      createAccess,
      access
    }: {
      retailer: {
        name: string
        address?: string
        phone?: string
        is_active?: boolean
      }
      createAccess: boolean
      access?: {
        email: string
        password: string
      }
    } = body

    if (!retailer?.name) {
      return NextResponse.json(
        { error: 'Le nom du retailer est requis' },
        { status: 400 }
      )
    }

    if (createAccess && (!access?.email || !access?.password)) {
      return NextResponse.json(
        { error: 'Email et mot de passe requis pour créer un accès' },
        { status: 400 }
      )
    }

    // 5. Créer le retailer
    const { data: newRetailer, error: retailerError } = await adminClient
      .from('retailers')
      .insert({
        name: retailer.name,
        address: retailer.address || null,
        phone: retailer.phone || null,
        is_active: retailer.is_active !== false
      })
      .select()
      .single()

    if (retailerError) {
      console.error('Retailer creation error:', retailerError)
      return NextResponse.json(
        { error: 'Erreur lors de la création du retailer' },
        { status: 500 }
      )
    }

    let authUserId: string | null = null
    let userEmail: string | null = null

    // 6. Créer l'accès si demandé
    if (createAccess && access) {
      console.log('[DEBUG] Creating Auth user for email:', access.email)

      // Créer l'utilisateur Supabase Auth
      const { data: authData, error: authError } = await adminClient.auth.admin.createUser({
        email: access.email,
        password: access.password,
        email_confirm: true,
        user_metadata: {
          role: 'retailer',
          created_via_admin: true
        }
      })

      if (authError) {
        console.error('[ERROR] Auth user creation failed:', {
          message: authError.message,
          status: authError.status,
          name: authError.name
        })

        // Rollback: supprimer le retailer
        await adminClient.from('retailers').delete().eq('id', newRetailer.id)

        if (authError.message?.includes('already registered')) {
          return NextResponse.json(
            { error: 'Cet email est déjà utilisé' },
            { status: 409 }
          )
        }

        return NextResponse.json(
          { error: `Erreur création compte: ${authError.message}` },
          { status: 500 }
        )
      }

      console.log('[DEBUG] Auth user created successfully:', authData.user.id)
      authUserId = authData.user.id
      userEmail = authData.user.email!

      // Créer le profil
      const { error: profileInsertError } = await adminClient
        .from('profiles')
        .insert({
          user_id: authUserId,
          role: 'retailer',
          retailer_id: newRetailer.id
        })

      if (profileInsertError) {
        // Rollback: supprimer l'auth user et le retailer
        await adminClient.auth.admin.deleteUser(authUserId)
        await adminClient.from('retailers').delete().eq('id', newRetailer.id)

        console.error('Profile creation error:', profileInsertError)
        return NextResponse.json(
          { error: 'Erreur lors de la création du profil utilisateur' },
          { status: 500 }
        )
      }
    }

    // 7. Retourner le résultat
    return NextResponse.json({
      success: true,
      retailer: {
        id: newRetailer.id,
        name: newRetailer.name
      },
      access: createAccess ? {
        user_id: authUserId,
        email: userEmail,
        password: access!.password
      } : null
    })

  } catch (error: any) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Erreur serveur inattendue: ' + error.message },
      { status: 500 }
    )
  }
}
