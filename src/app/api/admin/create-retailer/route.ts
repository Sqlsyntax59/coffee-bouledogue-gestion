import { NextRequest, NextResponse } from 'next/server'
import { adminClient, isEmail, requireAdmin, serverError } from '@/lib/adminApi'

export async function POST(request: NextRequest) {
  try {
    const guard = await requireAdmin(request)
    if (!guard.ok) return guard.response

    const body = await request.json()
    const { retailer, createAccess, access } = (body ?? {}) as {
      retailer?: { name?: unknown; address?: unknown; phone?: unknown; is_active?: unknown }
      createAccess?: boolean
      access?: { email?: unknown }
    }

    if (typeof retailer?.name !== 'string' || !retailer.name.trim()) {
      return NextResponse.json({ error: 'Le nom du retailer est requis' }, { status: 400 })
    }
    if (retailer.name.length > 200) {
      return NextResponse.json({ error: 'Nom trop long' }, { status: 400 })
    }
    if (retailer.address !== undefined && retailer.address !== null && (typeof retailer.address !== 'string' || retailer.address.length > 500)) {
      return NextResponse.json({ error: 'Adresse invalide' }, { status: 400 })
    }
    if (retailer.phone !== undefined && retailer.phone !== null && (typeof retailer.phone !== 'string' || retailer.phone.length > 50)) {
      return NextResponse.json({ error: 'Téléphone invalide' }, { status: 400 })
    }

    if (createAccess && !access?.email) {
      return NextResponse.json({ error: 'Email requis pour créer un accès' }, { status: 400 })
    }
    if (createAccess && !isEmail(access?.email)) {
      return NextResponse.json({ error: 'Email invalide' }, { status: 400 })
    }

    const { data: newRetailer, error: retailerError } = await adminClient
      .from('retailers')
      .insert({
        name: retailer.name,
        address: (retailer.address as string | null | undefined) || null,
        phone: (retailer.phone as string | null | undefined) || null,
        is_active: retailer.is_active !== false,
      })
      .select()
      .single()

    if (retailerError) {
      console.error('Retailer creation error:', retailerError)
      return NextResponse.json({ error: 'Erreur lors de la création du retailer' }, { status: 500 })
    }

    let authUserId: string | null = null
    let userEmail: string | null = null

    if (createAccess && isEmail(access?.email)) {
      const { data: authData, error: authError } = await adminClient.auth.admin.inviteUserByEmail(
        access.email,
        {
          data: {
            role: 'retailer',
            retailer_id: newRetailer.id,
            retailer_name: newRetailer.name,
            retailer_address: newRetailer.address || '',
            retailer_phone: newRetailer.phone || '',
            created_via_admin: true,
          },
          redirectTo: `${request.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || ''}/auth/callback?type=invite`,
        }
      )

      if (authError) {
        console.error('[ERROR] User invitation failed:', {
          message: authError.message,
          status: authError.status,
        })

        // Rollback: remove the retailer
        await adminClient.from('retailers').delete().eq('id', newRetailer.id)

        if (authError.message?.includes('already registered')) {
          return NextResponse.json({ error: 'Cet email est déjà utilisé' }, { status: 409 })
        }

        // Do not expose provider error details to the client (logged above)
        return NextResponse.json({ error: "Erreur lors de l'envoi de l'invitation" }, { status: 500 })
      }

      authUserId = authData.user.id
      userEmail = authData.user.email!

      const { error: profileInsertError } = await adminClient
        .from('profiles')
        .insert({ user_id: authUserId, role: 'retailer', retailer_id: newRetailer.id })

      if (profileInsertError) {
        // Rollback: remove the auth user and the retailer
        await adminClient.auth.admin.deleteUser(authUserId)
        await adminClient.from('retailers').delete().eq('id', newRetailer.id)

        console.error('Profile creation error:', profileInsertError)
        return NextResponse.json({ error: 'Erreur lors de la création du profil utilisateur' }, { status: 500 })
      }
    }

    return NextResponse.json({
      success: true,
      retailer: { id: newRetailer.id, name: newRetailer.name },
      access: createAccess
        ? { user_id: authUserId, email: userEmail, invitation_sent: true }
        : null,
    })
  } catch (error) {
    console.error('Unexpected error:', error)
    return serverError()
  }
}
