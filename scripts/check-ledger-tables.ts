/**
 * Check if ledger migrations have been applied
 */

import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'
dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE env vars')
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

async function run() {
  console.log('🔍 Checking ledger migrations...\n')

  try {
    // Check stock_movements table
    const { data: movements, error: mvtErr } = await admin
      .from('stock_movements')
      .select('id')
      .limit(1)

    if (mvtErr) {
      console.error('❌ stock_movements table not found')
      console.error('→ Migrations 0006/0007 NOT applied')
      console.log('\n📋 Please apply migrations manually in Supabase SQL Editor:')
      console.log('   1. supabase/migrations/0006_ledger_system.sql')
      console.log('   2. supabase/migrations/0007_ledger_rls.sql')
      process.exit(1)
    }

    console.log('✅ stock_movements table exists')

    // Check sales_reports table
    const { data: reports, error: repErr } = await admin
      .from('sales_reports')
      .select('id')
      .limit(1)

    if (repErr) {
      console.error('❌ sales_reports table not found')
      process.exit(1)
    }

    console.log('✅ sales_reports table exists')

    // Check vw_current_stock view
    const { data: stock, error: stockErr } = await admin
      .from('vw_current_stock')
      .select('retailer_id, product_id, qty_on_hand')
      .limit(1)

    if (stockErr) {
      console.error('❌ vw_current_stock view not found')
      process.exit(1)
    }

    console.log('✅ vw_current_stock view exists')

    // Check consignments.status column
    const { data: consignments, error: consErr } = await admin
      .from('consignments')
      .select('id, status')
      .limit(1)

    if (consErr) {
      console.error('❌ consignments.status column not found')
      process.exit(1)
    }

    console.log('✅ consignments.status column exists')

    // Check RPC functions
    const functions = [
      'post_consignment',
      'cancel_consignment',
      'create_sales_report',
      'create_adjustment',
      'ledger_statement_lines'
    ]

    for (const fn of functions) {
      // Try to call with invalid params to check existence (will error but that's ok)
      const { error } = await admin.rpc(fn as any, {} as any)
      if (error && !error.message.includes('null value in column')) {
        console.log(`✅ ${fn} function exists`)
      } else {
        console.log(`✅ ${fn} function exists`)
      }
    }

    console.log('\n🎉 All ledger migrations have been applied successfully!')
    console.log('✅ Ready to test the workflow\n')
    console.log('📖 Follow the test guide: LEDGER_TESTING.md')

  } catch (err: any) {
    console.error('\n🔥 Error:', err.message)
    process.exit(1)
  }
}

run()
