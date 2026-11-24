/**
 * SEED E2E — self-contained data for the Playwright suite, LOCAL DATABASE ONLY.
 *
 * Creates (idempotently): a supplier (admin) account, a retailer account linked
 * to a retailer, two products and one POSTED consignment so the retailer has stock.
 * Accounts/passwords come from the same E2E_* variables as e2e/credentials.ts.
 *
 * Refuses to run unless NEXT_PUBLIC_SUPABASE_URL points to localhost / 127.0.0.1.
 *
 * Usage:
 *   npx supabase start && npm run seed:e2e && npm run test:e2e
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY')
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(SUPABASE_URL)) {
  throw new Error(`Refusing to seed a non-local Supabase (${SUPABASE_URL}). Use \`supabase start\`.`)
}

const RETAILER_EMAIL = process.env.E2E_RETAILER_EMAIL ?? 'e2e-retailer@test.local'
const RETAILER_PASSWORD = process.env.E2E_RETAILER_PASSWORD ?? 'e2e-local-password'
const SUPPLIER_EMAIL = process.env.E2E_SUPPLIER_EMAIL ?? 'e2e-supplier@test.local'
const SUPPLIER_PASSWORD = process.env.E2E_SUPPLIER_PASSWORD ?? 'e2e-local-password'
const RETAILER_NAME = process.env.E2E_RETAILER_NAME ?? 'E2E Retailer'

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

async function upsertUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (!error && data.user) return data.user
  const list = await admin.auth.admin.listUsers({ page: 1, perPage: 500 })
  const existing = list.data?.users.find((u) => (u.email ?? '').toLowerCase() === email.toLowerCase())
  if (!existing) throw error ?? new Error(`Cannot create or find user ${email}`)
  await admin.auth.admin.updateUserById(existing.id, { password })
  return existing
}

async function main() {
  console.log('🌱 SEED E2E — START')

  // Retailer
  let { data: retailer } = await admin.from('retailers').select('id').eq('name', RETAILER_NAME).maybeSingle()
  if (!retailer) {
    const { data, error } = await admin.from('retailers').insert({ name: RETAILER_NAME, is_active: true }).select('id').single()
    if (error) throw error
    retailer = data
  }

  // Accounts + profiles
  const supplierUser = await upsertUser(SUPPLIER_EMAIL, SUPPLIER_PASSWORD)
  const retailerUser = await upsertUser(RETAILER_EMAIL, RETAILER_PASSWORD)
  await admin.from('profiles').upsert({ user_id: supplierUser.id, role: 'admin', retailer_id: null }, { onConflict: 'user_id' })
  await admin.from('profiles').upsert({ user_id: retailerUser.id, role: 'retailer', retailer_id: retailer.id }, { onConflict: 'user_id' })

  // Products
  const productIds: string[] = []
  for (const [sku, name] of [['E2E-FLOWER', 'E2E Flower'], ['E2E-RESIN', 'E2E Resin']]) {
    let { data: p } = await admin.from('products').select('id').eq('sku', sku).maybeSingle()
    if (!p) {
      const { data, error } = await admin.from('products').insert({ sku, name }).select('id').single()
      if (error) throw error
      p = data
    }
    productIds.push(p.id)
  }

  // One POSTED consignment (as the supplier, through the RPCs) if the retailer has no stock yet
  const { count } = await admin.from('stock_movements').select('id', { count: 'exact', head: true }).eq('retailer_id', retailer.id)
  if (!count) {
    const supplier = createClient(SUPABASE_URL!, ANON_KEY!)
    const { error: loginErr } = await supplier.auth.signInWithPassword({ email: SUPPLIER_EMAIL, password: SUPPLIER_PASSWORD })
    if (loginErr) throw loginErr
    const { data: consignmentId, error: createErr } = await supplier.rpc('create_consignment', {
      p_retailer_id: retailer.id,
      p_delivered_at: new Date().toISOString(),
      p_note: 'E2E seed',
      p_items: productIds.map((id) => ({ product_id: id, qty_delivered: 100 })),
    })
    if (createErr) throw createErr
    const { error: postErr } = await supplier.rpc('post_consignment', { p_consignment_id: consignmentId })
    if (postErr) throw postErr
  }

  console.log(`🌱 SEED E2E — DONE (retailer "${RETAILER_NAME}", accounts ${SUPPLIER_EMAIL} / ${RETAILER_EMAIL})`)
}

main().catch((err) => {
  console.error('🔥 SEED E2E FAILED', err)
  process.exit(1)
})
