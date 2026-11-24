import { NextRequest, NextResponse } from 'next/server'
import { adminClient, isUuid, requireAdmin, serverError } from '@/lib/adminApi'

export async function PATCH(request: NextRequest) {
  try {
    const guard = await requireAdmin(request)
    if (!guard.ok) return guard.response

    const body = await request.json()
    const { id, name, address, phone, is_active } = body ?? {}

    if (!id) {
      return NextResponse.json({ error: 'ID du retailer requis' }, { status: 400 })
    }
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'ID du retailer invalide' }, { status: 400 })
    }
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 200)) {
      return NextResponse.json({ error: 'Nom invalide' }, { status: 400 })
    }
    if (address !== undefined && address !== null && (typeof address !== 'string' || address.length > 500)) {
      return NextResponse.json({ error: 'Adresse invalide' }, { status: 400 })
    }
    if (phone !== undefined && phone !== null && (typeof phone !== 'string' || phone.length > 50)) {
      return NextResponse.json({ error: 'Téléphone invalide' }, { status: 400 })
    }
    if (is_active !== undefined && typeof is_active !== 'boolean') {
      return NextResponse.json({ error: 'is_active invalide' }, { status: 400 })
    }

    const updateData: Record<string, unknown> = {}
    if (name !== undefined) updateData.name = name
    if (address !== undefined) updateData.address = address
    if (phone !== undefined) updateData.phone = phone
    if (is_active !== undefined) updateData.is_active = is_active

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'Aucune donnée à mettre à jour' }, { status: 400 })
    }

    const { data: updatedRetailer, error: updateError } = await adminClient
      .from('retailers')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (updateError) {
      console.error('Retailer update error:', updateError)
      return NextResponse.json({ error: 'Erreur lors de la mise à jour du retailer' }, { status: 500 })
    }

    return NextResponse.json({ success: true, retailer: updatedRetailer })
  } catch (error) {
    console.error('Unexpected error:', error)
    return serverError()
  }
}
