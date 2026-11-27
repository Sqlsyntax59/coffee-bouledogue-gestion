/**
 * BIZ-02 TESTS — adjustment approval workflow (see docs/beta-next/BIZ-02-SPEC.md)
 *
 * SPEC ONLY: the feature is NOT implemented. These tests describe the target behaviour and
 * are disabled unless BIZ02_IMPLEMENTED=1. They are not part of `verify:local`.
 *
 * Expected objects (proposed, to be confirmed with the owner):
 *   table stock_adjustment_requests(id, retailer_id, product_id, qty_delta, reason, status,
 *         requested_by, requested_at, decided_by, decided_at, decision_note, movement_id)
 *   rpc request_adjustment(p_retailer_id, p_product_id, p_qty_delta, p_reason) -> uuid (request id)
 *   rpc decide_adjustment(p_request_id, p_approve, p_note)
 *   rpc cancel_adjustment_request(p_request_id)
 *
 * Usage (local DB only, after implementation): BIZ02_IMPLEMENTED=1 npm run test:biz02
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient, SupabaseClient } from '@supabase/supabase-js'

// Implemented in 0026 and corrected in 0027: part of verify:local. BIZ02_IMPLEMENTED=0 skips them.
if (process.env.BIZ02_IMPLEMENTED === '0') {
  console.log('BIZ-02 tests skipped (BIZ02_IMPLEMENTED=0).')
  process.exit(0)
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(URL)) {
  throw new Error(`Refusing to run against a non-local Supabase (${URL || 'unset'})`)
}

const svc = createClient(URL, SERVICE)
const stamp = Date.now()
let passed = 0
let failed = 0
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`✅ PASS: ${name}`) } else { failed++; console.log(`❌ FAIL: ${name} ${detail}`) }
}

async function login(email: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON)
  const { error } = await c.auth.signInWithPassword({ email, password: 'password123' })
  if (error) throw new Error(`login ${email}: ${error.message}`)
  return c
}
async function user(email: string, role: 'admin' | 'retailer', retailerId: string | null) {
  let { data, error } = await svc.auth.admin.createUser({ email, password: 'password123', email_confirm: true })
  if (error) data = { user: (await svc.auth.admin.listUsers({ page: 1, perPage: 500 })).data.users.find((u) => u.email === email)! } as typeof data
  await svc.from('profiles').upsert({ user_id: data!.user!.id, role, retailer_id: retailerId }, { onConflict: 'user_id' })
}
const stock = async (r: string, p: string) =>
  Number((await svc.from('vw_current_stock').select('qty_on_hand').eq('retailer_id', r).eq('product_id', p).maybeSingle()).data?.qty_on_hand ?? 0)
const movementsFor = async (requestId: string) =>
  (await svc.from('stock_movements').select('id,qty_delta').eq('source_table', 'stock_adjustment_requests').eq('source_id', requestId)).data ?? []

async function run() {
  console.log('🧾 BIZ-02 TESTS — START\n')
  const { data: rA } = await svc.from('retailers').insert({ name: `biz02-A-${stamp}`, is_active: true }).select().single()
  const { data: rB } = await svc.from('retailers').insert({ name: `biz02-B-${stamp}`, is_active: true }).select().single()
  const { data: p } = await svc.from('products').insert({ sku: `B02-${stamp}`, name: 'BIZ02' }).select().single()
  await user('supplier@test.local', 'admin', null)
  await user(`biz02a-${stamp}@test.local`, 'retailer', rA!.id)
  await user(`biz02b-${stamp}@test.local`, 'retailer', rB!.id)
  const sup = await login('supplier@test.local')
  const a = await login(`biz02a-${stamp}@test.local`)
  const b = await login(`biz02b-${stamp}@test.local`)
  const anon = createClient(URL, ANON)

  // stock of 10 for retailer A
  const { data: cid } = await sup.rpc('create_consignment', { p_retailer_id: rA!.id, p_delivered_at: new Date().toISOString(), p_note: 'biz02', p_items: [{ product_id: p!.id, qty_delivered: 10 }] })
  await sup.rpc('post_consignment', { p_consignment_id: cid })

  const req = (c: SupabaseClient, retailer: string, delta: number, reason = 'biz02') =>
    c.rpc('request_adjustment', { p_retailer_id: retailer, p_product_id: p!.id, p_qty_delta: delta, p_reason: reason })

  // T1
  const t1 = await req(a, rA!.id, 5)
  const id1 = t1.data as string
  const row1 = (await svc.from('stock_adjustment_requests').select('*').eq('id', id1).single()).data
  check('T1 positive request is PENDING, no movement, stock unchanged', !t1.error && row1?.status === 'PENDING' && (await movementsFor(id1)).length === 0 && (await stock(rA!.id, p!.id)) === 10)
  check('T13 request records requester, date and reason', !!row1?.requested_by && !!row1?.requested_at && row1?.reason === 'biz02')

  // T6
  check('T6 retailer cannot approve', !!(await a.rpc('decide_adjustment', { p_request_id: id1, p_approve: true, p_note: 'self' })).error)
  // T2
  const t2 = await sup.rpc('decide_adjustment', { p_request_id: id1, p_approve: true, p_note: 'ok' })
  const row2 = (await svc.from('stock_adjustment_requests').select('*').eq('id', id1).single()).data
  check('T2 approval creates exactly one +5 ADJUSTMENT movement', !t2.error && row2?.status === 'APPROVED' && !!row2?.movement_id && (await movementsFor(id1)).length === 1 && (await stock(rA!.id, p!.id)) === 15)
  check('T13 decision records decider and date', !!row2?.decided_by && !!row2?.decided_at)
  // T4
  check('T4 second approval is refused', !!(await sup.rpc('decide_adjustment', { p_request_id: id1, p_approve: true, p_note: 'again' })).error && (await movementsFor(id1)).length === 1)

  // T5 concurrent approvals
  const id5 = (await req(a, rA!.id, 3)).data as string
  await Promise.allSettled([
    sup.rpc('decide_adjustment', { p_request_id: id5, p_approve: true, p_note: 'c1' }),
    sup.rpc('decide_adjustment', { p_request_id: id5, p_approve: true, p_note: 'c2' }),
  ])
  check('T5 concurrent approvals apply once', (await movementsFor(id5)).length === 1 && (await stock(rA!.id, p!.id)) === 18)

  // T3 reject
  const id3 = (await req(a, rA!.id, 2)).data as string
  await sup.rpc('decide_adjustment', { p_request_id: id3, p_approve: false, p_note: 'no' })
  check('T3 rejection creates no movement', (await svc.from('stock_adjustment_requests').select('status').eq('id', id3).single()).data?.status === 'REJECTED' && (await movementsFor(id3)).length === 0)

  // T7 / T8 negative adjustments (decision D1)
  const t7 = await req(a, rA!.id, -2)
  check('T7 negative adjustment within stock is applied and recorded', !t7.error && (await stock(rA!.id, p!.id)) === 16)
  const t8 = await req(a, rA!.id, -1000)
  check('T8 negative adjustment beyond stock is refused', !!t8.error && (await stock(rA!.id, p!.id)) === 16)

  // T9 / T10 / T11 / T15
  check('T9 retailer cannot adjust another retailer', !!(await req(b, rA!.id, 1)).error)
  check('T10 anon cannot call the RPCs', !!(await req(anon, rA!.id, 1)).error)
  check('T11 retailer cannot insert into stock_movements directly', !!(await a.from('stock_movements').insert({ retailer_id: rA!.id, product_id: p!.id, qty_delta: 99, movement_type: 'ADJUSTMENT', source_table: 'x', source_id: '00000000-0000-0000-0000-000000000000' })).error)
  // T17 (0027, D2): the supplier cannot write or delete the ledger directly either
  const supIns = await sup.from('stock_movements').insert({ retailer_id: rA!.id, product_id: p!.id, qty_delta: 99, movement_type: 'ADJUSTMENT', source_table: 'x', source_id: '00000000-0000-0000-0000-000000000000' })
  check('T17 supplier cannot insert into stock_movements directly', !!supIns.error, '(insert allowed: SEC-04)')
  const { data: someMove } = await svc.from('stock_movements').select('id').eq('retailer_id', rA!.id).limit(1).maybeSingle()
  const supDel = await sup.from('stock_movements').delete().eq('id', someMove!.id).select('id')
  check('T17 supplier cannot delete a ledger row directly', !supDel.error && (supDel.data ?? []).length === 0, '(delete allowed: SEC-04)')
  check('T11 retailer cannot insert into stock_adjustment_requests directly', !!(await a.from('stock_adjustment_requests').insert({ retailer_id: rA!.id, product_id: p!.id, qty_delta: 1, reason: 'x', status: 'APPROVED' })).error)
  check('T15 zero quantity refused', !!(await req(a, rA!.id, 0)).error)
  check('T15 empty reason refused', !!(await req(a, rA!.id, 1, '   ')).error)

  // T12 cancel
  const id12 = (await req(a, rA!.id, 1)).data as string
  check('T12 retailer cancels a pending request', !(await a.rpc('cancel_adjustment_request', { p_request_id: id12 })).error && (await svc.from('stock_adjustment_requests').select('status').eq('id', id12).single()).data?.status === 'CANCELLED')
  check('T12 a decided request cannot be cancelled', !!(await a.rpc('cancel_adjustment_request', { p_request_id: id1 })).error)

  // T14 isolation
  const seenByB = (await b.from('stock_adjustment_requests').select('retailer_id')).data ?? []
  check('T14 retailer B sees none of retailer A requests', seenByB.every((r) => r.retailer_id === rB!.id))

  // T16 ledger integrity
  const sum = ((await svc.from('stock_movements').select('qty_delta').eq('retailer_id', rA!.id).eq('product_id', p!.id)).data ?? []).reduce((s, m) => s + m.qty_delta, 0)
  check('T16 stock view equals the ledger sum and is never negative', sum === (await stock(rA!.id, p!.id)) && sum >= 0, `(sum=${sum})`)

  console.log(`\n🧾 BIZ-02 TESTS — DONE: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

run().catch((err) => { console.error('\n🔥 BIZ-02 TESTS FAILED\n', err); process.exit(1) })
