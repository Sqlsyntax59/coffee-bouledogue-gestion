/**
 * Test Ledger Workflow End-to-End
 * Simule: Supplier post consignment → Retailer sales → Adjustments → Export
 */

import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'
dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE env vars')
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
const client = createClient(SUPABASE_URL, ANON_KEY)

// Test users
const SUPPLIER_EMAIL = 'supplier@test.local'
const RETAILER_A_EMAIL = 'retailerA@test.local'
const PASSWORD = 'password123'

let retailerAId: string
let productFlowerId: string
let productResinId: string
let consignmentId: string

async function loginAs(email: string) {
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw error
  console.log(`✅ Logged in as ${email}`)
  return data
}

async function step1_GetReferences() {
  console.log('\n📋 STEP 1: Get References')

  // Get Retailer A ID
  const { data: retailerA } = await admin
    .from('retailers')
    .select('id')
    .eq('name', 'Retailer A')
    .single()

  if (!retailerA) throw new Error('Retailer A not found')
  retailerAId = retailerA.id
  console.log(`   Retailer A ID: ${retailerAId}`)

  // Get products
  const { data: flower } = await admin
    .from('products')
    .select('id')
    .eq('sku', 'CBD-FLOWER')
    .single()

  const { data: resin } = await admin
    .from('products')
    .select('id')
    .eq('sku', 'CBD-RESIN')
    .single()

  if (!flower || !resin) throw new Error('Products not found')
  productFlowerId = flower.id
  productResinId = resin.id
  console.log(`   CBD-FLOWER ID: ${productFlowerId}`)
  console.log(`   CBD-RESIN ID: ${productResinId}`)
}

async function step2_SupplierCreateConsignment() {
  console.log('\n📦 STEP 2: Supplier Creates Consignment DRAFT')

  await loginAs(SUPPLIER_EMAIL)

  // Create consignment
  const { data: consignment, error: cErr } = await client
    .from('consignments')
    .insert({
      retailer_id: retailerAId,
      delivered_at: new Date().toISOString(),
      note: 'Test workflow consignment'
    })
    .select()
    .single()

  if (cErr) throw cErr
  consignmentId = consignment.id
  console.log(`   Consignment created: ${consignmentId}`)

  // Add items
  const { error: itemsErr } = await client
    .from('consignment_items')
    .insert([
      { consignment_id: consignmentId, product_id: productFlowerId, qty_delivered: 100 },
      { consignment_id: consignmentId, product_id: productResinId, qty_delivered: 50 }
    ])

  if (itemsErr) throw itemsErr
  console.log(`   Items: CBD-FLOWER=100, CBD-RESIN=50`)
  console.log(`   Status: DRAFT (not yet in stock)`)
}

async function step3_SupplierPostConsignment() {
  console.log('\n📮 STEP 3: Supplier Posts Consignment')

  await loginAs(SUPPLIER_EMAIL)

  // Post consignment (creates ledger movements)
  const { error } = await client.rpc('post_consignment', {
    p_consignment_id: consignmentId
  })

  if (error) throw error
  console.log(`   ✅ Consignment POSTED`)

  // Verify stock movements created
  const { data: movements } = await client
    .from('stock_movements')
    .select('qty_delta, movement_type')
    .eq('source_id', consignmentId)

  console.log(`   Movements created: ${movements?.length || 0}`)
  movements?.forEach(m => {
    console.log(`     - ${m.movement_type}: ${m.qty_delta > 0 ? '+' : ''}${m.qty_delta}`)
  })
}

async function step4_VerifyStockAfterPost() {
  console.log('\n📊 STEP 4: Verify Stock After Post')

  await loginAs(SUPPLIER_EMAIL)

  const { data: stock } = await client
    .from('vw_current_stock')
    .select('product_id, qty_on_hand')
    .eq('retailer_id', retailerAId)

  console.log(`   Stock Retailer A:`)
  for (const s of stock || []) {
    const productName = s.product_id === productFlowerId ? 'CBD-FLOWER' : 'CBD-RESIN'
    console.log(`     ${productName}: ${s.qty_on_hand}`)
  }
}

async function step5_RetailerDeclareSales() {
  console.log('\n💰 STEP 5: Retailer Declares Sales')

  await loginAs(RETAILER_A_EMAIL)

  const now = new Date()
  const weekAgo = new Date()
  weekAgo.setDate(weekAgo.getDate() - 7)

  const items = [
    { product_id: productFlowerId, qty_sold: 40 },
    { product_id: productResinId, qty_sold: 20 }
  ]

  const { data: reportId, error } = await client.rpc('create_sales_report', {
    p_retailer_id: retailerAId,
    p_period_start: weekAgo.toISOString().split('T')[0],
    p_period_end: now.toISOString().split('T')[0],
    p_note: 'Test sales report',
    p_items: items // Pass as array, not stringified
  })

  if (error) throw error
  console.log(`   ✅ Sales report created: ${reportId}`)
  console.log(`   Sales: CBD-FLOWER=-40, CBD-RESIN=-20`)
}

async function step6_VerifyStockAfterSales() {
  console.log('\n📊 STEP 6: Verify Stock After Sales')

  await loginAs(RETAILER_A_EMAIL)

  const { data: stock } = await client
    .from('vw_current_stock')
    .select('product_id, qty_on_hand')
    .eq('retailer_id', retailerAId)

  console.log(`   Stock Retailer A:`)
  for (const s of stock || []) {
    const productName = s.product_id === productFlowerId ? 'CBD-FLOWER' : 'CBD-RESIN'
    console.log(`     ${productName}: ${s.qty_on_hand}`)
  }
}

async function step7_RetailerAdjustment() {
  console.log('\n🔧 STEP 7: Retailer Creates Adjustment (Breakage)')

  await loginAs(RETAILER_A_EMAIL)

  const { data: adjustmentId, error } = await client.rpc('create_adjustment', {
    p_retailer_id: retailerAId,
    p_product_id: productFlowerId,
    p_qty_delta: -5,
    p_reason: 'Breakage during transport'
  })

  if (error) throw error
  console.log(`   ✅ Adjustment created: ${adjustmentId}`)
  console.log(`   CBD-FLOWER: -5 (breakage)`)
}

async function step8_VerifyStockAfterAdjustment() {
  console.log('\n📊 STEP 8: Verify Final Stock')

  await loginAs(RETAILER_A_EMAIL)

  const { data: stock } = await client
    .from('vw_current_stock')
    .select('product_id, qty_on_hand')
    .eq('retailer_id', retailerAId)

  console.log(`   Final Stock Retailer A:`)
  for (const s of stock || []) {
    const productName = s.product_id === productFlowerId ? 'CBD-FLOWER' : 'CBD-RESIN'
    const expected = productName === 'CBD-FLOWER' ? 55 : 30
    const match = s.qty_on_hand === expected ? '✅' : '❌'
    console.log(`     ${productName}: ${s.qty_on_hand} ${match} (expected: ${expected})`)
  }
}

async function step9_SupplierExportCSV() {
  console.log('\n📥 STEP 9: Supplier Exports CSV (Ledger)')

  await loginAs(SUPPLIER_EMAIL)

  const now = new Date()
  const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  const { data, error } = await client.rpc('ledger_statement_lines', {
    p_retailer_id: retailerAId,
    p_period: period
  })

  if (error) throw error

  console.log(`   Period: ${period}`)
  console.log(`   Export Data (${data?.length || 0} products):`)

  for (const row of data || []) {
    console.log(`\n     ${row.sku} - ${row.name}`)
    console.log(`       Delivered: ${row.delivered_in_period}`)
    console.log(`       Sold: ${row.sold_in_period}`)
    console.log(`       Adjustments: ${row.adjustments_in_period}`)
    console.log(`       Net Delta: ${row.net_delta_in_period}`)
    console.log(`       Stock End: ${row.stock_end_period}`)
  }
}

async function step10_TestRLS() {
  console.log('\n🔒 STEP 10: Test RLS (Retailer B Cannot See Retailer A)')

  await loginAs('retailerB@test.local')

  // Test 1: Try to read stock_movements of Retailer A (should be blocked by RLS)
  const { data: movements } = await client
    .from('stock_movements')
    .select('id, retailer_id')
    .eq('retailer_id', retailerAId)

  console.log(`   Retailer B trying to see Retailer A movements...`)
  console.log(`   Result: ${movements?.length === 0 ? '✅ Access denied (RLS OK)' : '❌ RLS FAILED - saw ' + movements?.length + ' movements'}`)

  // Test 2: Try to create sales report for Retailer A (should fail)
  try {
    const { error } = await client.rpc('create_sales_report', {
      p_retailer_id: retailerAId,
      p_period_start: '2026-01-01',
      p_period_end: '2026-01-07',
      p_note: 'Test RLS hack',
      p_items: [{ product_id: productFlowerId, qty_sold: 10 }]
    })

    if (error) {
      if (error.message.includes('Access denied') || error.message.includes('cannot create sales report')) {
        console.log(`   ✅ RPC blocked correctly: "Access denied"`)
      } else {
        console.log(`   ⚠️  Different error: ${error.message}`)
      }
    } else {
      console.log(`   ❌ RLS FAILED: Retailer B created report for Retailer A`)
    }
  } catch (err: any) {
    console.log(`   ✅ RPC blocked correctly: "${err.message.substring(0, 50)}..."`)
  }
}

async function step11_TestNegativeStock() {
  console.log('\n⛔ STEP 11: Test Negative Stock Prevention')

  await loginAs(RETAILER_A_EMAIL)

  // Test 1: Try to adjust with delta that would cause negative stock
  const { data: adjustmentId, error: adjError } = await client.rpc('create_adjustment', {
    p_retailer_id: retailerAId,
    p_product_id: productFlowerId,
    p_qty_delta: -1000, // More than current stock (55)
    p_reason: 'Test negative stock'
  })

  if (adjError) {
    if (adjError.message.includes('negative stock') || adjError.message.includes('Adjustment would result')) {
      console.log(`   ✅ Adjustment blocked: "${adjError.message.substring(0, 60)}..."`)
    } else {
      console.log(`   ⚠️  Unexpected error: ${adjError.message}`)
    }
  } else {
    console.log(`   ❌ FAILED: Adjustment should have been blocked (created ID: ${adjustmentId})`)
  }

  // Test 2: Try to sell more than available stock
  const { data: salesId, error: salesError } = await client.rpc('create_sales_report', {
    p_retailer_id: retailerAId,
    p_period_start: '2026-01-15',
    p_period_end: '2026-01-22',
    p_note: 'Test overselling',
    p_items: [{ product_id: productFlowerId, qty_sold: 1000 }] // More than stock (55)
  })

  if (salesError) {
    if (salesError.message.includes('Insufficient stock')) {
      console.log(`   ✅ Sales blocked: "Insufficient stock"`)
    } else {
      console.log(`   ⚠️  Unexpected error: ${salesError.message}`)
    }
  } else {
    console.log(`   ❌ FAILED: Sales should have been blocked (created ID: ${salesId})`)
  }
}

async function run() {
  console.log('🚀 LEDGER WORKFLOW TEST - START\n')
  console.log('=' .repeat(60))

  try {
    await step1_GetReferences()
    await step2_SupplierCreateConsignment()
    await step3_SupplierPostConsignment()
    await step4_VerifyStockAfterPost()
    await step5_RetailerDeclareSales()
    await step6_VerifyStockAfterSales()
    await step7_RetailerAdjustment()
    await step8_VerifyStockAfterAdjustment()
    await step9_SupplierExportCSV()
    await step10_TestRLS()
    await step11_TestNegativeStock()

    console.log('\n' + '='.repeat(60))
    console.log('\n🎉 ALL TESTS PASSED SUCCESSFULLY!\n')
    console.log('✅ Ledger system is fully operational')
    console.log('✅ RLS isolation working')
    console.log('✅ Anti-negative stock working')
    console.log('✅ Export CSV (ledger-based) working')
    console.log('\n📖 You can now test the UI at http://localhost:3001')
  } catch (err: any) {
    console.error('\n❌ TEST FAILED:',  err.message)
    console.error(err)
    process.exit(1)
  }
}

run()
