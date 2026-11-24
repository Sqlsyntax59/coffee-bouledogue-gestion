/**
 * SEED BETA — Données de test réalistes (3 retailers, consignments, sales, adjustments)
 * 100% idempotent — relançable sans erreur
 *
 * Usage :
 *   npm run seed:beta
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

// This seed creates accounts with a well-known test password: local database only.
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(SUPABASE_URL) && process.env.ALLOW_REMOTE_SEED !== '1') {
  throw new Error(`Refusing to seed a non-local Supabase (${SUPABASE_URL}). Set ALLOW_REMOTE_SEED=1 to override (not for production).`)
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

// -----------------------------------------------------------------------------
// TYPES
// -----------------------------------------------------------------------------

type Retailer = { id: string; name: string }
type Product = { id: string; sku: string; name: string }

// -----------------------------------------------------------------------------
// CONSTANTS
// -----------------------------------------------------------------------------

const PASSWORD = 'password123'

const BETA_RETAILERS = [
  { name: 'Beta Retailer 1', email: 'beta-r1@test.local' },
  { name: 'Beta Retailer 2', email: 'beta-r2@test.local' },
  { name: 'Beta Retailer 3', email: 'beta-r3@test.local' }
]

// M-1 dynamique
function getLastMonth(): { periodStart: string; periodEnd: string } {
  const now = new Date()
  const y = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()
  const m = now.getMonth() === 0 ? 12 : now.getMonth() // 1-indexed
  const start = `${y}-${String(m).padStart(2, '0')}-01`
  const lastDay = new Date(y, m, 0).getDate()
  const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { periodStart: start, periodEnd: end }
}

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

async function ensureConsignment(
  retailerId: string,
  note: string
): Promise<{ id: string; status: string }> {
  const { data: existing, error: selErr } = await admin
    .from('consignments')
    .select('id,status')
    .eq('retailer_id', retailerId)
    .eq('note', note)
    .limit(1)

  if (selErr) throw selErr
  if (existing && existing.length === 1) return existing[0] as { id: string; status: string }

  const { data: created, error: insErr } = await admin
    .from('consignments')
    .insert({
      retailer_id: retailerId,
      delivered_at: new Date().toISOString(),
      note,
      status: 'DRAFT'
    })
    .select('id,status')
    .single()

  if (insErr) throw insErr
  return created as { id: string; status: string }
}

async function ensureConsignmentItem(consignmentId: string, productId: string, qty: number) {
  const { data: existing, error: selErr } = await admin
    .from('consignment_items')
    .select('id')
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

async function postConsignmentDirect(
  consignmentId: string,
  retailerId: string,
  currentStatus: string
) {
  // Idempotent: déjà POSTED → rien à faire
  if (currentStatus === 'POSTED') {
    console.log(`  Consignment ${consignmentId} déjà POSTED, skip`)
    return
  }

  // Récupérer les items du consignment
  const { data: items, error: itemsErr } = await admin
    .from('consignment_items')
    .select('product_id,qty_delivered')
    .eq('consignment_id', consignmentId)

  if (itemsErr) throw itemsErr

  // Créer les stock_movements CONSIGNMENT_POSTED
  for (const item of items!) {
    const { error: mvErr } = await admin.from('stock_movements').insert({
      retailer_id: retailerId,
      product_id: item.product_id,
      qty_delta: item.qty_delivered,
      movement_type: 'CONSIGNMENT_POSTED',
      source_table: 'consignments',
      source_id: consignmentId,
      note: 'Posted consignment'
    })
    if (mvErr) throw mvErr
  }

  // Mettre à jour le status
  const { error: updErr } = await admin
    .from('consignments')
    .update({ status: 'POSTED', posted_at: new Date().toISOString() })
    .eq('id', consignmentId)

  if (updErr) throw updErr
  console.log(`  Consignment ${consignmentId} -> POSTED`)
}

async function ensureSalesReport(
  retailerId: string,
  periodStart: string,
  periodEnd: string,
  note: string,
  items: { productId: string; qtySold: number }[]
): Promise<string | null> {
  // Vérifier si le report existe déjà (UNIQUE constraint)
  const { data: existing, error: selErr } = await admin
    .from('sales_reports')
    .select('id')
    .eq('retailer_id', retailerId)
    .eq('period_start', periodStart)
    .eq('period_end', periodEnd)
    .limit(1)

  if (selErr) throw selErr
  if (existing && existing.length === 1) {
    console.log(`  Sales report déjà existant pour ${periodStart}/${periodEnd}, skip`)
    return existing[0].id
  }

  // Créer le sales_report
  const { data: report, error: insErr } = await admin
    .from('sales_reports')
    .insert({
      retailer_id: retailerId,
      period_start: periodStart,
      period_end: periodEnd,
      note,
      submitted_at: new Date().toISOString()
    })
    .select('id')
    .single()

  if (insErr) throw insErr
  const reportId = report!.id

  // Créer les items + stock_movements SALE
  for (const item of items) {
    const { error: itemErr } = await admin.from('sales_report_items').insert({
      report_id: reportId,
      product_id: item.productId,
      qty_sold: item.qtySold
    })
    if (itemErr) throw itemErr

    const { error: mvErr } = await admin.from('stock_movements').insert({
      retailer_id: retailerId,
      product_id: item.productId,
      qty_delta: -item.qtySold,
      movement_type: 'SALE',
      source_table: 'sales_reports',
      source_id: reportId,
      note
    })
    if (mvErr) throw mvErr
  }

  console.log(`  Sales report créé: ${reportId}`)
  return reportId
}

async function ensureAdjustment(
  retailerId: string,
  productId: string,
  qtyDelta: number,
  reason: string
): Promise<string | null> {
  // Vérifier si un adjustment avec la même note existe déjà pour ce retailer+product
  const { data: existing, error: selErr } = await admin
    .from('stock_movements')
    .select('id')
    .eq('retailer_id', retailerId)
    .eq('product_id', productId)
    .eq('movement_type', 'ADJUSTMENT')
    .eq('note', reason)
    .limit(1)

  if (selErr) throw selErr
  if (existing && existing.length === 1) {
    console.log(`  Adjustment "${reason}" déjà existant, skip`)
    return existing[0].id
  }

  // Créer le stock_movement ADJUSTMENT
  const { data: mv, error: insErr } = await admin
    .from('stock_movements')
    .insert({
      retailer_id: retailerId,
      product_id: productId,
      qty_delta: qtyDelta,
      movement_type: 'ADJUSTMENT',
      source_table: 'adjustments',
      source_id: crypto.randomUUID(),
      note: reason
    })
    .select('id')
    .single()

  if (insErr) throw insErr
  console.log(`  Adjustment créé: ${mv!.id}`)
  return mv!.id
}

// -----------------------------------------------------------------------------
// SEED
// -----------------------------------------------------------------------------

interface SeedResult {
  retailers: { name: string; id: string }[]
  products: { sku: string; id: string }[]
  consignments: { retailer: string; id: string; status: string }[]
  salesReports: { retailer: string; id: string | null; period: string }[]
  adjustments: { retailer: string; id: string | null; reason: string }[]
}

async function run() {
  console.log('=== SEED BETA — START ===\n')

  const result: SeedResult = {
    retailers: [],
    products: [],
    consignments: [],
    salesReports: [],
    adjustments: []
  }

  // 1) Auth users + retailers + profiles
  console.log('[1] Création users + retailers + profiles...')
  const retailers: Retailer[] = []

  for (const r of BETA_RETAILERS) {
    const user = await upsertUser(r.email)
    const retailer = await ensureRetailerByName(r.name)
    retailers.push(retailer)

    const { error: profileErr } = await admin.from('profiles').upsert({
      user_id: user.id,
      role: 'retailer',
      retailer_id: retailer.id
    })
    if (profileErr) throw profileErr

    result.retailers.push({ name: retailer.name, id: retailer.id })
    console.log(`  ${r.name} -> user=${user.id}, retailer=${retailer.id}`)
  }

  // 2) Products
  console.log('\n[2] Produits (upsert)...')
  const products = await ensureProducts()
  const flower = products.find(p => p.sku === 'CBD-FLOWER')!
  const resin = products.find(p => p.sku === 'CBD-RESIN')!
  result.products.push({ sku: flower.sku, id: flower.id })
  result.products.push({ sku: resin.sku, id: resin.id })
  console.log(`  CBD-FLOWER=${flower.id}`)
  console.log(`  CBD-RESIN=${resin.id}`)

  // 3) Consignments pour chaque retailer (DRAFT -> POSTED direct)
  console.log('\n[3] Consignments (1 par retailer, 2 items chacun)...')
  for (const retailer of retailers) {
    const consignment = await ensureConsignment(retailer.id, `Beta delivery ${retailer.name}`)
    await ensureConsignmentItem(consignment.id, flower.id, 100)
    await ensureConsignmentItem(consignment.id, resin.id, 100)
    await postConsignmentDirect(consignment.id, retailer.id, consignment.status)
    result.consignments.push({ retailer: retailer.name, id: consignment.id, status: 'POSTED' })
  }

  // 4) M-1 period
  const { periodStart, periodEnd } = getLastMonth()
  console.log(`\n[4] Période M-1 : ${periodStart} → ${periodEnd}`)

  // 5) R1 — sales report M-1
  console.log('\n[5] R1 — Sales report M-1...')
  const r1ReportId = await ensureSalesReport(
    retailers[0].id,
    periodStart,
    periodEnd,
    'Beta R1 ventes M-1',
    [
      { productId: flower.id, qtySold: 20 },
      { productId: resin.id, qtySold: 20 }
    ]
  )
  result.salesReports.push({
    retailer: retailers[0].name,
    id: r1ReportId,
    period: `${periodStart} → ${periodEnd}`
  })

  // 6) R2 — sales report M-1 + adjustment
  console.log('\n[6] R2 — Sales report M-1 + adjustment...')
  const r2ReportId = await ensureSalesReport(
    retailers[1].id,
    periodStart,
    periodEnd,
    'Beta R2 ventes M-1',
    [
      { productId: flower.id, qtySold: 20 },
      { productId: resin.id, qtySold: 20 }
    ]
  )
  result.salesReports.push({
    retailer: retailers[1].name,
    id: r2ReportId,
    period: `${periodStart} → ${periodEnd}`
  })

  const adjId = await ensureAdjustment(
    retailers[1].id,
    flower.id,
    -5,
    'Casse constatée'
  )
  result.adjustments.push({
    retailer: retailers[1].name,
    id: adjId,
    reason: 'Casse constatée'
  })

  // 7) R3 — PAS de sales report (test cron reminder)
  console.log('\n[7] R3 — Pas de sales report (volontaire, test cron reminder)')
  result.salesReports.push({
    retailer: retailers[2].name,
    id: null,
    period: 'AUCUN (test reminder)'
  })

  // 8) Récap
  console.log('\n' + '='.repeat(70))
  console.log('RECAPITULATIF SEED BETA')
  console.log('='.repeat(70))

  console.log('\nRetailers:')
  console.table(result.retailers)

  console.log('\nProduits:')
  console.table(result.products)

  console.log('\nConsignments:')
  console.table(result.consignments)

  console.log('\nSales Reports:')
  console.table(result.salesReports)

  console.log('\nAdjustments:')
  console.table(result.adjustments)

  console.log('\n=== SEED BETA — DONE ===')
}

run().catch(err => {
  console.error('SEED BETA FAILED')
  console.error(err)
  process.exit(1)
})
