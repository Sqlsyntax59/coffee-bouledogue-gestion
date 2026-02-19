/**
 * CONCURRENCY TESTS — Depot Supervision
 * Tests atomicity of RPCs under concurrent requests.
 *
 * Requires:
 *   - Supabase running with migrations 0013+ applied
 *   - seed data: supplier + retailerA + products + at least 1 POSTED consignment
 *
 * Usage:
 *   npx ts-node scripts/concurrency-tests.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient, SupabaseClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY')
}

async function login(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

let passed = 0
let failed = 0

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.log(`❌ FAIL: ${message}`)
    failed++
  } else {
    console.log(`✅ PASS: ${message}`)
    passed++
  }
}

async function getStock(client: SupabaseClient, retailerId: string, productId: string): Promise<number> {
  const { data } = await client
    .from('vw_current_stock')
    .select('qty_on_hand')
    .eq('retailer_id', retailerId)
    .eq('product_id', productId)
    .single()
  return data?.qty_on_hand ?? 0
}

async function countMovements(client: SupabaseClient, sourceId: string, type: string): Promise<number> {
  const { data } = await client
    .from('stock_movements')
    .select('id')
    .eq('source_id', sourceId)
    .eq('movement_type', type)
  return data?.length ?? 0
}

async function run() {
  console.log('⚡ CONCURRENCY TESTS — START\n')

  const supplier = await login('supplier@test.local', 'password123')
  const retailerA = await login('retailerA@test.local', 'password123')

  // Get retailer A info
  const { data: retailers } = await retailerA.from('retailers').select('id')
  const retailerAId = retailers![0].id

  // Get a product with stock
  const { data: stockRows } = await retailerA
    .from('vw_current_stock')
    .select('product_id, qty_on_hand')
    .eq('retailer_id', retailerAId)
    .gt('qty_on_hand', 0)
    .limit(1)

  if (!stockRows || stockRows.length === 0) {
    console.log('⚠️ No product with stock > 0 found. Skipping concurrency tests.')
    console.log('   Ensure seed data has at least one POSTED consignment.')
    return
  }

  const productId = stockRows[0].product_id
  const initialStock = stockRows[0].qty_on_hand

  console.log(`📦 Test product: ${productId}, initial stock: ${initialStock}\n`)

  // =========================================================================
  // TEST 1: Concurrent double-post should not create duplicate movements
  // =========================================================================
  console.log('--- Test 1: Concurrent double-post ---')

  // Create a DRAFT consignment
  const { data: consignment } = await supplier
    .from('consignments')
    .insert({ retailer_id: retailerAId, status: 'DRAFT' })
    .select()
    .single()

  await supplier
    .from('consignment_items')
    .insert({ consignment_id: consignment!.id, product_id: productId, qty_delivered: 5 })

  // Fire two concurrent post requests
  const [result1, result2] = await Promise.allSettled([
    supplier.rpc('post_consignment', { p_consignment_id: consignment!.id }),
    supplier.rpc('post_consignment', { p_consignment_id: consignment!.id }),
  ])

  // Both should succeed (idempotent), but only one set of movements
  const movements = await countMovements(supplier, consignment!.id, 'CONSIGNMENT_POSTED')
  assert(movements === 1, `Concurrent double-post: exactly 1 set of movements (got ${movements})`)

  const stockAfterPost = await getStock(retailerA, retailerAId, productId)
  assert(stockAfterPost === initialStock + 5, `Stock after post: ${initialStock} + 5 = ${stockAfterPost}`)

  // =========================================================================
  // TEST 2: Concurrent sales that would exceed stock — only one should succeed
  // =========================================================================
  console.log('\n--- Test 2: Concurrent sales exceeding stock ---')

  const currentStock = await getStock(retailerA, retailerAId, productId)
  const qtyPerSale = Math.ceil(currentStock * 0.7) // Each tries to sell 70%

  if (currentStock < 2) {
    console.log('⚠️ Stock too low for concurrent sales test. Skipping.')
  } else {
    const now = new Date()
    const dateA = `2099-01-${String(now.getDate()).padStart(2, '0')}`
    const dateB = `2099-02-${String(now.getDate()).padStart(2, '0')}`

    const [saleA, saleB] = await Promise.allSettled([
      retailerA.rpc('create_sales_report', {
        p_retailer_id: retailerAId,
        p_period_start: dateA,
        p_period_end: dateA,
        p_note: 'Concurrency test A',
        p_items: [{ product_id: productId, qty_sold: qtyPerSale }],
      }),
      retailerA.rpc('create_sales_report', {
        p_retailer_id: retailerAId,
        p_period_start: dateB,
        p_period_end: dateB,
        p_note: 'Concurrency test B',
        p_items: [{ product_id: productId, qty_sold: qtyPerSale }],
      }),
    ])

    const aOk = saleA.status === 'fulfilled' && !saleA.value.error
    const bOk = saleB.status === 'fulfilled' && !saleB.value.error

    // With advisory lock, they serialize. If stock < 2*qty, only one can succeed.
    if (currentStock < 2 * qtyPerSale) {
      const exactlyOne = (aOk && !bOk) || (!aOk && bOk)
      assert(exactlyOne, `Concurrent sales: exactly one succeeded (A=${aOk}, B=${bOk})`)
    }

    const finalStock = await getStock(retailerA, retailerAId, productId)
    assert(finalStock >= 0, `Stock never negative after concurrent sales: ${finalStock}`)

    // Cleanup: delete test reports
    if (aOk && saleA.status === 'fulfilled') {
      await retailerA.rpc('delete_my_sales_report', { p_report_id: saleA.value.data })
    }
    if (bOk && saleB.status === 'fulfilled') {
      await retailerA.rpc('delete_my_sales_report', { p_report_id: saleB.value.data })
    }
  }

  // =========================================================================
  // TEST 3: Concurrent post + cancel — one must win, no duplicates
  // =========================================================================
  console.log('\n--- Test 3: Concurrent post + cancel ---')

  // Create a new DRAFT consignment for this test
  const { data: consignment2 } = await supplier
    .from('consignments')
    .insert({ retailer_id: retailerAId, status: 'DRAFT' })
    .select()
    .single()

  await supplier
    .from('consignment_items')
    .insert({ consignment_id: consignment2!.id, product_id: productId, qty_delivered: 3 })

  // First post it
  await supplier.rpc('post_consignment', { p_consignment_id: consignment2!.id })

  // Now fire concurrent cancel + re-post
  const [cancelResult, repostResult] = await Promise.allSettled([
    supplier.rpc('cancel_consignment', {
      p_consignment_id: consignment2!.id,
      p_reason: 'Concurrency test cancel',
    }),
    supplier.rpc('post_consignment', { p_consignment_id: consignment2!.id }),
  ])

  // Check final status
  const { data: finalConsignment } = await supplier
    .from('consignments')
    .select('status')
    .eq('id', consignment2!.id)
    .single()

  assert(
    finalConsignment!.status === 'CANCELLED' || finalConsignment!.status === 'POSTED',
    `Concurrent post+cancel: final status is consistent: ${finalConsignment!.status}`
  )

  const cancelMovements = await countMovements(supplier, consignment2!.id, 'CONSIGNMENT_CANCELLED')
  assert(cancelMovements <= 1, `No duplicate cancel movements: ${cancelMovements}`)

  // =========================================================================
  // Cleanup test consignments
  // =========================================================================
  console.log('\n--- Cleanup ---')

  // Cancel test consignment 1 if still POSTED
  const { data: c1 } = await supplier.from('consignments').select('status').eq('id', consignment!.id).single()
  if (c1?.status === 'POSTED') {
    await supplier.rpc('cancel_consignment', {
      p_consignment_id: consignment!.id,
      p_reason: 'Test cleanup',
    })
  }

  console.log(`\n⚡ CONCURRENCY TESTS — DONE: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

run().catch((err) => {
  console.error('\n🔥 CONCURRENCY TESTS FAILED\n')
  console.error(err)
  process.exit(1)
})
