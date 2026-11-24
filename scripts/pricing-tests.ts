/**
 * PRICING / SETTLEMENT TESTS (BIZ-03) — LOCAL DATABASE ONLY
 *
 * Scenarios T1–T13 of docs/beta-next/PRICING-SPEC.md, plus:
 *   T15 sales declared before a price existed are valued at the current price ("estimated")
 *   T16 two concurrent restocks never settle the same sales twice
 * T14 (non-regression) = the other suites (RLS, ledger, concurrency, E2E).
 *
 * Prerequisites: `supabase start` + migrations up to 0025.
 * Usage: npx ts-node scripts/pricing-tests.ts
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
const PASSWORD = 'pricing-local-password'
let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail = '') {
  if (ok) { passed++; console.log(`✅ PASS: ${name}`) }
  else { failed++; console.log(`❌ FAIL: ${name} ${detail}`) }
}

async function login(email: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON)
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw new Error(`login ${email}: ${error.message}`)
  return c
}

async function user(email: string, role: 'admin' | 'retailer', retailerId: string | null) {
  const { data, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (error) throw new Error(`createUser ${email}: ${error.message}`)
  await svc.from('profiles').upsert({ user_id: data.user!.id, role, retailer_id: retailerId }, { onConflict: 'user_id' })
}

async function must<T>(p: PromiseLike<{ data: T; error: any }>, label: string): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(`${label}: ${error.message}`)
  return data
}

const num = (v: unknown) => Number(v ?? 0)

async function run() {
  console.log('💶 PRICING TESTS — START\n')

  // ---------------------------------------------------------------- fixtures
  const A = await must(svc.from('retailers').insert({ name: `pricing-A-${stamp}`, is_active: true }).select().single(), 'retailer A') as any
  const B = await must(svc.from('retailers').insert({ name: `pricing-B-${stamp}`, is_active: true }).select().single(), 'retailer B') as any
  const mk = async (k: string) => (await must(svc.from('products').insert({ sku: `PR-${k}-${stamp}`, name: `PR ${k}` }).select().single(), `product ${k}`)) as any
  const P1 = await mk('1')
  const P2 = await mk('2')
  const P3 = await mk('3') // never priced
  const P4 = await mk('4') // priced after being sold

  await user(`pricing-supplier-${stamp}@test.local`, 'admin', null)
  await user(`pricing-a-${stamp}@test.local`, 'retailer', A.id)
  await user(`pricing-b-${stamp}@test.local`, 'retailer', B.id)
  const supplier = await login(`pricing-supplier-${stamp}@test.local`)
  const retA = await login(`pricing-a-${stamp}@test.local`)
  const retB = await login(`pricing-b-${stamp}@test.local`)
  const anon = createClient(URL, ANON)

  const deliver = async (retailerId: string, items: [any, number][], post = true) => {
    const id = (await must(supplier.rpc('create_consignment', {
      p_retailer_id: retailerId, p_delivered_at: new Date().toISOString(), p_note: 'pricing-test',
      p_items: items.map(([p, q]) => ({ product_id: p.id, qty_delivered: q })),
    }), 'create_consignment')) as unknown as string
    if (post) await must(supplier.rpc('post_consignment', { p_consignment_id: id }), 'post_consignment')
    return id
  }
  const sell = async (client: SupabaseClient, retailerId: string, items: [any, number][], day: number) =>
    (await must(client.rpc('create_sales_report', {
      p_retailer_id: retailerId, p_period_start: `2026-0${1 + (day % 8)}-01`, p_period_end: `2026-0${1 + (day % 8)}-${10 + day}`, p_note: 'pricing-test',
      p_items: items.map(([p, q]) => ({ product_id: p.id, qty_sold: q })),
    }), 'create_sales_report')) as unknown as string
  const fin = async (retailerId: string) => {
    const rows = (await must(supplier.rpc('supplier_financials'), 'supplier_financials')) as any[]
    return rows.find((r) => r.retailer_id === retailerId)
  }
  const frozen = async (reportId: string, product: any) => {
    const item = (await svc.from('sales_report_items').select('id').eq('report_id', reportId).eq('product_id', product.id).single()).data
    const row = (await svc.from('sales_item_prices').select('unit_price_ht').eq('sales_report_item_id', item!.id).maybeSingle()).data
    return row ? num(row.unit_price_ht) : null
  }

  // Prices: default P1 = 10, P2 = 5; exception for depot A on P1 = 8
  await must(supplier.from('product_prices').upsert([
    { product_id: P1.id, default_price_ht: 10 },
    { product_id: P2.id, default_price_ht: 5 },
  ]), 'set default prices')
  await must(supplier.from('retailer_product_prices').upsert({ retailer_id: A.id, product_id: P1.id, price_ht: 8 }), 'set A exception')

  // First deliveries (first restock settles nothing)
  await deliver(A.id, [[P1, 20], [P2, 10], [P3, 5]])
  await deliver(B.id, [[P1, 10], [P4, 6]])

  // ---------------------------------------------------------------- T1 / T2 / T7: frozen prices
  const rA1 = await sell(retA, A.id, [[P1, 5], [P2, 2], [P3, 1]], 1)
  const rB1 = await sell(retB, B.id, [[P1, 3], [P4, 2]], 1)
  check('T1 default price applies when no depot price (P2 → 5 €)', (await frozen(rA1, P2)) === 5)
  check('T2 depot exception wins (A/P1 → 8 €)', (await frozen(rA1, P1)) === 8)
  check('T2 other depots keep the default (B/P1 → 10 €)', (await frozen(rB1, P1)) === 10)
  check('T7 unpriced product: no frozen price', (await frozen(rA1, P3)) === null)

  // ---------------------------------------------------------------- T3: price change does not touch past sales
  await must(supplier.from('retailer_product_prices').upsert({ retailer_id: A.id, product_id: P1.id, price_ht: 9 }), 'change A price')
  check('T3 changing the price keeps the frozen 8 €', (await frozen(rA1, P1)) === 8)
  let fA = await fin(A.id)
  check('T3 amount due A = 5×8 + 2×5 = 50 €', num(fA?.due_ht) === 50, `(got ${fA?.due_ht})`)
  check('T7 unpriced sold line is flagged (1 line)', num(fA?.due_unpriced_lines) === 1, `(got ${fA?.due_unpriced_lines})`)

  // ---------------------------------------------------------------- T8 / T11: stock value
  // A stock: P1 15 × 9 + P2 8 × 5 + P3 4 × (no price) = 175
  check('T8 potential payments A = 175 €', num(fA?.stock_value_ht) === 175, `(got ${fA?.stock_value_ht})`)
  check('T8 unpriced product in stock is flagged', num(fA?.unpriced_in_stock) === 1, `(got ${fA?.unpriced_in_stock})`)
  const myValue = await retA.rpc('my_stock_value')
  check('T11 retailer sees its own stock value, rounded to 10 € (175 → 180)', !myValue.error && num(myValue.data) === 180, `(got ${myValue.data} ${myValue.error?.message ?? ''})`)
  const myValueB = await retB.rpc('my_stock_value')
  // B stock: P1 7 × 10 + P4 4 × (no price yet) = 70
  check('T11 each retailer only gets its own value (B = 70 €)', num(myValueB.data) === 70, `(got ${myValueB.data})`)

  // ---------------------------------------------------------------- T9: suggested restock
  const sug = (await must(supplier.rpc('suggested_restock', { p_retailer_id: A.id }), 'suggested_restock')) as any[]
  const q = (p: any) => sug.find((s) => s.product_id === p.id)
  check('T9 suggested restock = sold since last restock (P1 5, P2 2, P3 1)', q(P1)?.qty_sold === 5 && q(P2)?.qty_sold === 2 && q(P3)?.qty_sold === 1, JSON.stringify(sug))
  check('T9 suggestion flags the unpriced product', q(P3)?.unpriced === true)

  // ---------------------------------------------------------------- T4: restock settles the due amount
  const re1 = await deliver(A.id, [[P1, 5], [P2, 2]])
  const s1 = (await svc.from('consignment_settlements').select('*').eq('consignment_id', re1).single()).data
  check('T4 restock memorizes the settled amount (50 €)', num(s1?.amount_ht) === 50, `(got ${s1?.amount_ht})`)
  fA = await fin(A.id)
  check('T4 amount due back to 0 after the restock', num(fA?.due_ht) === 0, `(got ${fA?.due_ht})`)
  check('T4 collected this month includes the settlement', num(fA?.collected_month_ht) === 50, `(got ${fA?.collected_month_ht})`)

  // ---------------------------------------------------------------- T5: settled report cannot be deleted
  const del = await retA.rpc('delete_my_sales_report', { p_report_id: rA1 })
  const stillThere = (await svc.from('sales_reports').select('id').eq('id', rA1).maybeSingle()).data
  check('T5 deleting a settled report is refused', !!del.error && !!stillThere, del.error?.message ?? '(was deleted)')
  check('T5 the refusal message is explicit', /réglé lors d.un réassort/.test(del.error?.message ?? ''), del.error?.message)
  const s1b = (await svc.from('consignment_settlements').select('amount_ht').eq('consignment_id', re1).single()).data
  check('T5 settled amount unchanged', num(s1b?.amount_ht) === 50)
  const directDel = await svc.from('sales_report_items').delete().eq('report_id', rA1)
  check('T5 deleting lines of a settled report is refused too', !!directDel.error, '(lines deleted)')

  // ---------------------------------------------------------------- T6: a cancelled restock is not a settlement
  const rA2 = await sell(retA, A.id, [[P1, 2]], 2) // frozen at 9
  fA = await fin(A.id)
  check('T6 setup: new due 2 × 9 = 18 €', num(fA?.due_ht) === 18, `(got ${fA?.due_ht})`)
  const re2 = await deliver(A.id, [[P1, 2]])
  fA = await fin(A.id)
  check('T6 setup: restock settles it (due 0)', num(fA?.due_ht) === 0)
  await must(supplier.rpc('cancel_consignment', { p_consignment_id: re2, p_reason: 'pricing-test' }), 'cancel restock')
  const s2 = (await svc.from('consignment_settlements').select('voided_at').eq('consignment_id', re2).single()).data
  fA = await fin(A.id)
  check('T6 cancelling the restock voids its settlement', !!s2?.voided_at)
  check('T6 the sales are due again (18 €)', num(fA?.due_ht) === 18, `(got ${fA?.due_ht})`)
  check('T6 collected this month excludes the voided settlement (still 50 €)', num(fA?.collected_month_ht) === 50, `(got ${fA?.collected_month_ht})`)
  const del2 = await retA.rpc('delete_my_sales_report', { p_report_id: rA2 })
  check('T6 an unsettled report can still be deleted', !del2.error, del2.error?.message)

  // ---------------------------------------------------------------- T15: estimated values (price set after the sale)
  let fB = await fin(B.id)
  check('T15 before pricing P4: B due = 3 × 10 = 30 €, 1 unpriced line', num(fB?.due_ht) === 30 && num(fB?.due_unpriced_lines) === 1, JSON.stringify(fB))
  await must(supplier.from('product_prices').upsert({ product_id: P4.id, default_price_ht: 7 }), 'price P4')
  fB = await fin(B.id)
  check('T15 after pricing P4: B due = 30 + 2 × 7 = 44 €, flagged estimated', num(fB?.due_ht) === 44 && num(fB?.due_estimated_lines) === 1 && num(fB?.due_unpriced_lines) === 0, JSON.stringify(fB))

  // ---------------------------------------------------------------- T16: concurrent restocks never double count
  const rB2 = await sell(retB, B.id, [[P1, 1]], 3)
  void rB2
  const before = num((await fin(B.id))?.due_ht)
  const c1 = await deliver(B.id, [[P1, 1]], false)
  const c2 = await deliver(B.id, [[P1, 1]], false)
  const [p1, p2] = await Promise.all([
    supplier.rpc('post_consignment', { p_consignment_id: c1 }),
    supplier.rpc('post_consignment', { p_consignment_id: c2 }),
  ])
  check('T16 setup: both restocks posted', !p1.error && !p2.error, `${p1.error?.message ?? ''} ${p2.error?.message ?? ''}`)
  const settled = (await svc.from('consignment_settlements').select('amount_ht').in('consignment_id', [c1, c2])).data ?? []
  const total = settled.reduce((s, r) => s + num(r.amount_ht), 0)
  check(`T16 concurrent restocks settle the due amount exactly once (${before} €)`, total === before && num((await fin(B.id))?.due_ht) === 0, `(settled ${total})`)

  // ---------------------------------------------------------------- T10 / T12 / T13: access control
  for (const table of ['product_prices', 'retailer_product_prices', 'sales_item_prices', 'consignment_settlements', 'sales_report_settlements']) {
    const { data } = await retA.from(table).select('*')
    check(`T10 retailer reads no row from ${table}`, (data ?? []).length === 0, `(rows=${data?.length})`)
    const { data: anonData } = await anon.from(table).select('*')
    check(`T12 anon reads no row from ${table}`, (anonData ?? []).length === 0, `(rows=${anonData?.length})`)
  }
  check('T10 retailer cannot call supplier_financials', !!(await retA.rpc('supplier_financials')).error)
  check('T10 retailer cannot call suggested_restock', !!(await retA.rpc('suggested_restock', { p_retailer_id: A.id })).error)
  check('T12 anon cannot call my_stock_value', !!(await anon.rpc('my_stock_value')).error)
  check('T12 anon cannot call supplier_financials', !!(await anon.rpc('supplier_financials')).error)
  check('T12 anon cannot call suggested_restock', !!(await anon.rpc('suggested_restock', { p_retailer_id: A.id })).error)
  check('T12 supplier cannot call my_stock_value (retailer only)', !!(await supplier.rpc('my_stock_value')).error)

  const ins = await retA.from('product_prices').insert({ product_id: P3.id, default_price_ht: 1 })
  check('T13 retailer cannot create a price', !!ins.error)
  await retA.from('retailer_product_prices').update({ price_ht: 0 }).eq('retailer_id', A.id)
  const priceA = (await svc.from('retailer_product_prices').select('price_ht').eq('retailer_id', A.id).eq('product_id', P1.id).single()).data
  check('T13 retailer cannot change its price', num(priceA?.price_ht) === 9, `(price=${priceA?.price_ht})`)
  const fake = await retA.from('consignment_settlements').insert({ consignment_id: re1, retailer_id: A.id, sales_to: new Date().toISOString(), amount_ht: 0 })
  check('T13 retailer cannot write a settlement', !!fake.error)
  const helper = await supplier.rpc('effective_price_ht', { p_retailer_id: A.id, p_product_id: P1.id })
  check('internal helpers are not callable by clients (effective_price_ht)', !!helper.error)

  console.log(`\nDONE: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

run().catch((e) => {
  console.error('PRICING TESTS CRASHED:', e.message ?? e)
  process.exit(1)
})
