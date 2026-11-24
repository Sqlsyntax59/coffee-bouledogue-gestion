/**
 * LEDGER / RPC REGRESSION TESTS — LOCAL DATABASE ONLY
 *
 * Covers anomalies fixed in 1.4.0-beta.1:
 *   SEC-01  create_consignment is supplier-only and validates its input
 *   BIZ-01  cancel_consignment must not drive stock negative
 *   ARCH-02 delete_retailer_if_empty is atomic, refuses retailers with data, service_role only
 *   post_consignment idempotence
 *
 * Prerequisites: `supabase start`, `npm run seed:local` (supplier@test.local exists).
 * Usage: npx ts-node scripts/ledger-tests.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient, SupabaseClient } from '@supabase/supabase-js'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(URL)) {
  throw new Error(`Refusing to run against a non-local Supabase (${URL || 'unset'})`)
}
if (!ANON || !SERVICE) throw new Error('Missing NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY')

const svc = createClient(URL, SERVICE)
const stamp = Date.now()
let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail = '') {
  if (ok) { passed++; console.log(`✅ PASS: ${name}`) }
  else { failed++; console.log(`❌ FAIL: ${name} ${detail}`) }
}

async function login(email: string, password: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON)
  const { error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw new Error(`login ${email}: ${error.message}`)
  return c
}

async function ensureUser(email: string, password: string, role: 'admin' | 'retailer', retailerId: string | null) {
  let { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) {
    const list = await svc.auth.admin.listUsers({ page: 1, perPage: 500 })
    data = { user: list.data.users.find((u) => u.email === email)! } as typeof data
  }
  await svc.from('profiles').upsert({ user_id: data!.user!.id, role, retailer_id: retailerId }, { onConflict: 'user_id' })
  return data!.user!
}

const stockOf = async (retailerId: string, productId: string) =>
  Number((await svc.from('vw_current_stock').select('qty_on_hand').eq('retailer_id', retailerId).eq('product_id', productId).maybeSingle()).data?.qty_on_hand ?? 0)

async function run() {
  console.log('📒 LEDGER TESTS — START\n')

  // Fixtures (unique names, local DB)
  const { data: retailer } = await svc.from('retailers').insert({ name: `ledger-test-${stamp}`, is_active: true }).select().single()
  const { data: pX } = await svc.from('products').insert({ sku: `LT-X-${stamp}`, name: 'LT X' }).select().single()
  const { data: pY } = await svc.from('products').insert({ sku: `LT-Y-${stamp}`, name: 'LT Y' }).select().single()
  await ensureUser('supplier@test.local', 'password123', 'admin', null)
  const retailerEmail = `ledger-${stamp}@test.local`
  await ensureUser(retailerEmail, 'password123', 'retailer', retailer!.id)
  const supplier = await login('supplier@test.local', 'password123')
  const retailerClient = await login(retailerEmail, 'password123')
  const anon = createClient(URL, ANON)

  const consignArgs = (items: unknown[]) => ({
    p_retailer_id: retailer!.id, p_delivered_at: new Date().toISOString(), p_note: 'ledger-test', p_items: items,
  })
  const deliver = async (productId: string, qty: number) => {
    const { data: id, error } = await supplier.rpc('create_consignment', consignArgs([{ product_id: productId, qty_delivered: qty }]))
    if (error) throw error
    const { error: pe } = await supplier.rpc('post_consignment', { p_consignment_id: id })
    if (pe) throw pe
    return id as string
  }

  // --- SEC-01: authorization + validation of create_consignment ---------------------------------
  const ok = [{ product_id: pX!.id, qty_delivered: 1 }]
  check('create_consignment: anon denied', !!(await anon.rpc('create_consignment', consignArgs(ok))).error)
  check('create_consignment: retailer denied', !!(await retailerClient.rpc('create_consignment', consignArgs(ok))).error)
  check('create_consignment: qty_delivered = 0 rejected', !!(await supplier.rpc('create_consignment', consignArgs([{ product_id: pX!.id, qty_delivered: 0 }]))).error)
  check('create_consignment: negative qty rejected', !!(await supplier.rpc('create_consignment', consignArgs([{ product_id: pX!.id, qty_delivered: -3 }]))).error)
  check('create_consignment: empty items rejected', !!(await supplier.rpc('create_consignment', consignArgs([]))).error)
  check('create_consignment: unknown retailer rejected', !!(await supplier.rpc('create_consignment', { ...consignArgs(ok), p_retailer_id: '11111111-1111-1111-1111-111111111111' })).error)

  // --- post_consignment idempotence --------------------------------------------------------------
  const c0 = await deliver(pY!.id, 5)
  await supplier.rpc('post_consignment', { p_consignment_id: c0 })
  const { count: moves } = await svc.from('stock_movements').select('id', { count: 'exact', head: true }).eq('source_id', c0).eq('movement_type', 'CONSIGNMENT_POSTED')
  check('post_consignment is idempotent (1 movement per item)', moves === 1, `(movements=${moves})`)

  // --- BIZ-01: cancel must not make stock negative -----------------------------------------------
  const c1 = await deliver(pX!.id, 10)
  const { error: saleErr } = await retailerClient.rpc('create_sales_report', {
    p_retailer_id: retailer!.id, p_period_start: '2026-01-01', p_period_end: '2026-01-31', p_note: 'lt', p_items: [{ product_id: pX!.id, qty_sold: 4 }],
  })
  check('setup: retailer sells 4 of 10', !saleErr, saleErr?.message)
  const before = await stockOf(retailer!.id, pX!.id)
  const { error: cancelErr } = await supplier.rpc('cancel_consignment', { p_consignment_id: c1, p_reason: 'ledger-test' })
  const after = await stockOf(retailer!.id, pX!.id)
  const status1 = (await svc.from('consignments').select('status').eq('id', c1).single()).data?.status
  check('cancel_consignment refused when stock was sold', !!cancelErr, '(was allowed: negative stock)')
  check('refused cancel leaves stock and status unchanged', before === after && status1 === 'POSTED', `(stock ${before}->${after}, status=${status1})`)
  check('stock never negative after refused cancel', after >= 0, `(stock=${after})`)

  const { error: cancel0Err } = await supplier.rpc('cancel_consignment', { p_consignment_id: c0, p_reason: 'ledger-test' })
  check('cancel_consignment allowed when nothing was sold', !cancel0Err, cancel0Err?.message)
  check('cancel reverses the stock', (await stockOf(retailer!.id, pY!.id)) === 0)

  // --- ARCH-02: delete_retailer_if_empty ---------------------------------------------------------
  check('delete_retailer_if_empty: anon denied', !!(await anon.rpc('delete_retailer_if_empty', { p_retailer_id: retailer!.id })).error)
  check('delete_retailer_if_empty: authenticated (admin) denied', !!(await supplier.rpc('delete_retailer_if_empty', { p_retailer_id: retailer!.id })).error)
  const withData = await svc.rpc('delete_retailer_if_empty', { p_retailer_id: retailer!.id })
  check('delete_retailer_if_empty refuses a retailer with consignments', !!withData.error?.message.includes('HAS_CONSIGNMENTS'), `(${withData.error?.message})`)
  check('refused delete leaves the retailer in place', !!(await svc.from('retailers').select('id').eq('id', retailer!.id).maybeSingle()).data)

  const { data: empty } = await svc.from('retailers').insert({ name: `ledger-empty-${stamp}`, is_active: true }).select().single()
  const emptyUser = await ensureUser(`ledger-empty-${stamp}@test.local`, 'password123', 'retailer', empty!.id)
  const delOk = await svc.rpc('delete_retailer_if_empty', { p_retailer_id: empty!.id })
  check('delete_retailer_if_empty deletes an empty retailer and returns its user id', !delOk.error && delOk.data === emptyUser.id, `(${delOk.error?.message ?? delOk.data})`)
  check('retailer row and profile are gone', !(await svc.from('retailers').select('id').eq('id', empty!.id).maybeSingle()).data
    && !(await svc.from('profiles').select('user_id').eq('user_id', emptyUser.id).maybeSingle()).data)
  const unknown = await svc.rpc('delete_retailer_if_empty', { p_retailer_id: '22222222-2222-2222-2222-222222222222' })
  check('delete_retailer_if_empty: unknown id reports RETAILER_NOT_FOUND', !!unknown.error?.message.includes('RETAILER_NOT_FOUND'))

  console.log(`\n📒 LEDGER TESTS — DONE: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

run().catch((err) => {
  console.error('\n🔥 LEDGER TESTS FAILED\n', err)
  process.exit(1)
})
