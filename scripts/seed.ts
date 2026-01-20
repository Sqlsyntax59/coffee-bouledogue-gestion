/**
 * SEED MINIMAL — Tests RLS
 * Promptor v4.2 — STRICT / PRO
 *
 * Usage :
 *   npx ts-node scripts/seed.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

// -----------------------------------------------------------------------------
// ENV
// -----------------------------------------------------------------------------

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('ENV DEBUG:', {
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY ? 'SET' : 'MISSING'
  })
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

// -----------------------------------------------------------------------------
// TYPES
// -----------------------------------------------------------------------------

type Retailer = {
  id: string
  name: string
}

type Product = {
  id: string
  sku: string
  name: string
}

// -----------------------------------------------------------------------------
// CONSTANTS
// -----------------------------------------------------------------------------

const PASSWORD = 'password123'

const USERS = {
  supplier: { email: 'maleocokesix@gmail.com' },
  retailerA: { email: 'retailerA@test.local' },
  retailerB: { email: 'retailerB@test.local' }
}

const PERIOD = '2025-01'
const DELIVERY_DATE = '2025-01-10'

// -----------------------------------------------------------------------------
// HELPERS
// -----------------------------------------------------------------------------

async function findUserByEmail(email: string) {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 500 })
  if (error) throw error

  const match = data.users.find(u => (u.email ?? '').toLowerCase() === email.toLowerCase())
  if (!match) throw new Error(`User not found by email=${email}`)
  return match
}

async function upsertUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true
  })

  if (!error && data?.user) return data.user

  const errAny = error as any
  const code = errAny?.code
  const msg = String(errAny?.message ?? '').toLowerCase()

  if (code === 'email_exists' || msg.includes('already been registered') || msg.includes('email exists')) {
    return await findUserByEmail(email)
  }

  throw error
}

async function ensureRetailerByName(name: string): Promise<Retailer> {
  const { data: existing, error: selErr } = await admin
    .from('retailers')
    .select('id,name')
    .eq('name', name)
    .limit(1)

  if (selErr) throw selErr
  if (existing && existing.length === 1) return existing[0] as Retailer

  const { data: inserted, error: insErr } = await admin
    .from('retailers')
    .insert({ name, is_active: true })
    .select('id,name')
    .single()

  if (insErr) throw insErr
  return inserted as Retailer
}

async function ensureProducts(): Promise<Product[]> {
  const { data, error } = await admin
    .from('products')
    .upsert(
      [
        { sku: 'CBD-FLOWER', name: 'CBD Flower', is_active: true },
        { sku: 'CBD-RESIN', name: 'CBD Resin', is_active: true }
      ],
      { onConflict: 'sku' }
    )
    .select('id,sku,name')

  if (error) throw error
  if (!data || data.length < 2) throw new Error('Failed to ensure products')
  return data as Product[]
}

async function ensureConsignment(retailerId: string) {
  const { data: existing, error: selErr } = await admin
    .from('consignments')
    .select('id,retailer_id,delivered_at,note')
    .eq('retailer_id', retailerId)
    .eq('delivered_at', DELIVERY_DATE)
    .eq('note', 'Initial delivery')
    .limit(1)

  if (selErr) throw selErr
  if (existing && existing.length === 1) return existing[0]

  const { data: created, error: insErr } = await admin
    .from('consignments')
    .insert({
      retailer_id: retailerId,
      delivered_at: DELIVERY_DATE,
      note: 'Initial delivery'
    })
    .select('id,retailer_id,delivered_at,note')
    .single()

  if (insErr) throw insErr
  return created
}

async function ensureConsignmentItem(consignmentId: string, productId: string, qty: number) {
  const { data: existing, error: selErr } = await admin
    .from('consignment_items')
    .select('id,consignment_id,product_id')
    .eq('consignment_id', consignmentId)
    .eq('product_id', productId)
    .limit(1)

  if (selErr) throw selErr
  if (existing && existing.length === 1) return

  const { error: insErr } = await admin.from('consignment_items').insert({
    consignment_id: consignmentId,
    product_id: productId,
    qty_delivered: qty
  })
  if (insErr) throw insErr
}

async function ensureDeclaration(retailerId: string) {
  const { data: existing, error: selErr } = await admin
    .from('stock_declarations')
    .select('id,retailer_id,period')
    .eq('retailer_id', retailerId)
    .eq('period', PERIOD)
    .limit(1)

  if (selErr) throw selErr
  if (existing && existing.length === 1) return existing[0]

  const { data: created, error: insErr } = await admin
    .from('stock_declarations')
    .insert({
      retailer_id: retailerId,
      period: PERIOD,
      submitted_at: new Date().toISOString()
    })
    .select('id,retailer_id,period')
    .single()

  if (insErr) throw insErr
  return created
}

async function ensureDeclarationItem(declarationId: string, productId: string, onHand: number) {
  const { data: existing, error: selErr } = await admin
    .from('stock_declaration_items')
    .select('id,declaration_id,product_id')
    .eq('declaration_id', declarationId)
    .eq('product_id', productId)
    .limit(1)

  if (selErr) throw selErr

  if (existing && existing.length === 1) {
    const { error: updErr } = await admin
      .from('stock_declaration_items')
      .update({ qty_on_hand: onHand })
      .eq('id', existing[0].id)

    if (updErr) throw updErr
    return
  }

  const { error: insErr } = await admin.from('stock_declaration_items').insert({
    declaration_id: declarationId,
    product_id: productId,
    qty_on_hand: onHand
  })

  if (insErr) throw insErr
}

// -----------------------------------------------------------------------------
// SEED
// -----------------------------------------------------------------------------

async function run() {
  console.log('🌱 SEED — START')

  // 1) Auth users (idempotent)
  const supplierUser = await upsertUser(USERS.supplier.email)
  const retailerAUser = await upsertUser(USERS.retailerA.email)
  const retailerBUser = await upsertUser(USERS.retailerB.email)

  // 2) Retailers
  const retailerA = await ensureRetailerByName('Retailer A')
  const retailerB = await ensureRetailerByName('Retailer B')

  // 3) Profiles (IMPORTANT: supplier role = 'admin' pour matcher la contrainte DB + RLS)
  const { error: profilesError } = await admin.from('profiles').upsert([
    { user_id: supplierUser.id, role: 'admin', retailer_id: null },
    { user_id: retailerAUser.id, role: 'retailer', retailer_id: retailerA.id },
    { user_id: retailerBUser.id, role: 'retailer', retailer_id: retailerB.id }
  ])

  if (profilesError) throw profilesError

  // 4) Products
  const products = await ensureProducts()
  const flower = products.find(p => p.sku === 'CBD-FLOWER')!
  const resin = products.find(p => p.sku === 'CBD-RESIN')!

  // 5) Consignment (Retailer A) + items
  const consignment = await ensureConsignment(retailerA.id)
  await ensureConsignmentItem(consignment.id, flower.id, 100)
  await ensureConsignmentItem(consignment.id, resin.id, 50)

  // 6) Stock declaration (Retailer A) + items
  const declaration = await ensureDeclaration(retailerA.id)
  await ensureDeclarationItem(declaration.id, flower.id, 60)
  await ensureDeclarationItem(declaration.id, resin.id, 20)

  console.log('🌱 SEED — DONE')
}

run().catch(err => {
  console.error('🔥 SEED FAILED')
  console.error(err)
  process.exit(1)
})
