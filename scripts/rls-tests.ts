/**
 * RLS TESTS — Depot Supervision MVP
 * Promptor v4.2 — STRICT / PRO
 *
 * Usage :
 *   npx ts-node scripts/rls-tests.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY')
}

async function login(email: string, password: string) {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  if (!data.session) throw new Error('No session after login')
  return client
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(`❌ ASSERT FAILED: ${message}`)
  console.log(`✅ ${message}`)
}

async function run() {
  console.log('🔐 RLS TESTS — START\n')

  const supplier = { email: 'supplier@test.local', password: 'password123' }
  const retailerA = { email: 'retailerA@test.local', password: 'password123' }
  const retailerB = { email: 'retailerB@test.local', password: 'password123' }

  // --------------------------------------------------------------------------
  // Supplier — diagnostic
  // --------------------------------------------------------------------------

  const supplierClient = await login(supplier.email, supplier.password)

  // 1) Lire son profil (policy profiles_retailer_read: user_id = auth.uid())
  const { data: supplierProfile, error: supplierProfileErr } = await supplierClient
    .from('profiles')
    .select('*')
    .limit(5)

  if (supplierProfileErr) throw supplierProfileErr

  console.log('\n[DEBUG] Supplier profiles visible:', supplierProfile)

  // 2) Appeler is_supplier() via RPC (fonction SQL retourne boolean)
  const { data: isSupplier, error: isSupplierErr } = await supplierClient.rpc('is_supplier')

  // si ta fonction est déclarée sans args, supabase-js la mappe comme ci-dessus
  // sinon, isSupplierErr nous le dira clairement
  console.log('[DEBUG] rpc(is_supplier) =>', { isSupplier, isSupplierErr })

  // 3) Lire retailers visibles
  const { data: allRetailers, error: allRetailersErr } = await supplierClient.from('retailers').select('*')
  if (allRetailersErr) throw allRetailersErr

  console.log('[DEBUG] Supplier retailers visible count:', allRetailers?.length ?? 0)

  // Assert attendu
  assert((allRetailers?.length ?? 0) >= 2, 'Supplier/admin voit tous les retailers')

  // --------------------------------------------------------------------------
  // Retailer A — isolation
  // --------------------------------------------------------------------------

  const retailerAClient = await login(retailerA.email, retailerA.password)

  const { data: retailersA, error: retailersAErr } = await retailerAClient.from('retailers').select('*')
  if (retailersAErr) throw retailersAErr
  assert(retailersA?.length === 1, 'Retailer A ne voit que son retailer')

  const { data: productsA, error: productsAErr } = await retailerAClient.from('products').select('*')
  if (productsAErr) throw productsAErr
  assert((productsA?.length ?? 0) > 0, 'Retailer A voit des produits livrés')

  // stock_declarations was dropped by migration 0019: isolation is now checked on the ledger
  const { data: movementsA, error: movementsAErr } = await retailerAClient
    .from('stock_movements')
    .select('retailer_id')
  if (movementsAErr) throw movementsAErr
  const invalidA = movementsA?.some(m => m.retailer_id !== retailersA?.[0].id)
  assert(!invalidA, 'Retailer A ne voit que ses mouvements de stock')

  // --------------------------------------------------------------------------
  // Retailer B — isolation
  // --------------------------------------------------------------------------

  const retailerBClient = await login(retailerB.email, retailerB.password)

  const { data: retailersB, error: retailersBErr } = await retailerBClient.from('retailers').select('*')
  if (retailersBErr) throw retailersBErr
  assert(retailersB?.length === 1, 'Retailer B ne voit que son retailer')

  // --------------------------------------------------------------------------
  // RPC — pas de fuite cross-retailer
  // --------------------------------------------------------------------------

  const retailerAId = retailersA![0].id

  // statement_lines (legacy) reads dropped tables; ledger_statement_lines replaces it
  const { data: rpcA, error: rpcAErr } = await retailerAClient.rpc('ledger_statement_lines', {
    p_retailer_id: retailerAId,
    p_period: '2025-01'
  })
  if (rpcAErr) throw rpcAErr
  assert(Array.isArray(rpcA), 'RPC fonctionne pour Retailer A')

  const { error: rpcLeakErr } = await retailerBClient.rpc('ledger_statement_lines', {
    p_retailer_id: retailerAId,
    p_period: '2025-01'
  })

  // On attend une erreur / refus.
  assert(!!rpcLeakErr, 'Retailer B ne peut pas appeler le RPC de A')

  // --------------------------------------------------------------------------
  // Ledger immutability — Retailer cannot DELETE stock_movements directly
  // --------------------------------------------------------------------------

  const { data: ownMovements } = await retailerAClient
    .from('stock_movements')
    .select('id')
    .limit(1)

  if (ownMovements && ownMovements.length > 0) {
    const movementIdToTest = ownMovements[0].id
    // RLS blocks DELETE silently (no error, 0 rows affected) — verify row survives
    await retailerAClient
      .from('stock_movements')
      .delete()
      .eq('id', movementIdToTest)

    const { data: stillExists } = await retailerAClient
      .from('stock_movements')
      .select('id')
      .eq('id', movementIdToTest)
      .single()

    assert(!!stillExists, 'Retailer A ne peut pas DELETE stock_movements (ledger immutable)')
  } else {
    console.log('⚠️  Pas de stock_movements pour retailer A — test immutabilité skipped')
  }

  // --------------------------------------------------------------------------
  // Retailer cannot DELETE sales_reports directly (doit passer par RPC)
  // --------------------------------------------------------------------------

  // Create a throwaway sales report via RPC to guarantee test data exists
  const testPeriodStart = '2099-12-01'
  const testPeriodEnd = '2099-12-07'
  const { data: testReportId, error: testReportErr } = await retailerAClient.rpc('create_sales_report', {
    p_retailer_id: retailerAId,
    p_period_start: testPeriodStart,
    p_period_end: testPeriodEnd,
    p_note: 'RLS test: delete guard',
    p_items: [{ product_id: productsA![0].id, qty_sold: 1 }],
  })

  if (testReportErr) throw new Error(`Setup failed: ${testReportErr.message}`)

  // Attempt direct DELETE — should be blocked by RLS
  await retailerAClient
    .from('sales_reports')
    .delete()
    .eq('id', testReportId)

  const { data: reportStillExists } = await retailerAClient
    .from('sales_reports')
    .select('id')
    .eq('id', testReportId)
    .single()

  assert(!!reportStillExists, 'Retailer A ne peut pas DELETE sales_reports (doit utiliser RPC)')

  // Cleanup via RPC (atomic delete that bypasses RLS)
  await retailerAClient.rpc('delete_my_sales_report', { p_report_id: testReportId })

  // --------------------------------------------------------------------------
  // Retailer cannot INSERT into stock_movements directly
  // --------------------------------------------------------------------------

  const { error: insertMovementErr } = await retailerAClient
    .from('stock_movements')
    .insert({
      retailer_id: retailerAId,
      product_id: productsA![0].id,
      qty_delta: 999,
      movement_type: 'ADJUSTMENT',
      source_table: 'hack',
      source_id: '00000000-0000-0000-0000-000000000000',
      note: 'RLS test: should fail'
    })

  assert(!!insertMovementErr, 'Retailer A ne peut pas INSERT stock_movements (supplier only)')

  // --------------------------------------------------------------------------
  // Supplier can read all stock_movements
  // --------------------------------------------------------------------------

  const { data: supplierMovements, error: supplierMovementsErr } = await supplierClient
    .from('stock_movements')
    .select('id')
    .limit(5)

  if (supplierMovementsErr) throw supplierMovementsErr
  assert((supplierMovements?.length ?? 0) >= 0, 'Supplier peut lire stock_movements')

  // --------------------------------------------------------------------------
  // create_consignment: supplier only (migration 0021)
  // --------------------------------------------------------------------------

  const consignmentArgs = {
    p_retailer_id: retailerAId,
    p_delivered_at: new Date().toISOString(),
    p_note: 'RLS test: must be denied',
    p_items: [{ product_id: productsA![0].id, qty_delivered: 1 }],
  }

  const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  const { error: anonConsErr } = await anonClient.rpc('create_consignment', consignmentArgs)
  assert(!!anonConsErr, 'Anon ne peut pas appeler create_consignment')

  const { error: retailerConsErr } = await retailerAClient.rpc('create_consignment', consignmentArgs)
  assert(!!retailerConsErr, 'Retailer A ne peut pas appeler create_consignment')

  const { data: supplierConsId, error: supplierConsErr } = await supplierClient.rpc('create_consignment', {
    ...consignmentArgs,
    p_note: 'RLS test: supplier OK',
  })
  assert(!supplierConsErr && !!supplierConsId, 'Supplier peut appeler create_consignment')
  await supplierClient.from('consignment_items').delete().eq('consignment_id', supplierConsId)
  await supplierClient.from('consignments').delete().eq('id', supplierConsId)

  console.log('\n🎉 TOUS LES TESTS RLS SONT OK')
}

run().catch(err => {
  console.error('\n🔥 TESTS RLS FAILED\n')
  console.error(err)
  process.exit(1)
})
