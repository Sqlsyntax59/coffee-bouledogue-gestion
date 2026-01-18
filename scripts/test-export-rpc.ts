/**
 * Quick test for ledger_statement_lines RPC
 */

import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'
dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

const client = createClient(SUPABASE_URL, ANON_KEY)

async function run() {
  console.log('🧪 Testing ledger_statement_lines RPC...\n')

  // Login as supplier
  const { error: authErr } = await client.auth.signInWithPassword({
    email: 'supplier@test.local',
    password: 'password123'
  })

  if (authErr) {
    console.error('❌ Auth failed:', authErr.message)
    process.exit(1)
  }

  // Get Retailer A ID
  const { data: retailer } = await client
    .from('retailers')
    .select('id')
    .eq('name', 'Retailer A')
    .single()

  if (!retailer) {
    console.error('❌ Retailer A not found')
    process.exit(1)
  }

  // Call RPC
  const now = new Date()
  const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  console.log(`Testing: ledger_statement_lines(${retailer.id}, "${period}")\n`)

  const { data, error } = await client.rpc('ledger_statement_lines', {
    p_retailer_id: retailer.id,
    p_period: period
  })

  if (error) {
    console.error('❌ RPC failed:', error.message)
    console.error(error)
    console.log('\n⚠️  Migration 0008 NOT applied yet')
    console.log('Apply manually in Supabase SQL Editor:')
    console.log('supabase/migrations/0008_fix_ledger_ambiguity.sql')
    process.exit(1)
  }

  console.log('✅ RPC succeeded!')
  console.log(`\nReturned ${data?.length || 0} products:\n`)

  for (const row of data || []) {
    console.log(`  ${row.sku} - ${row.name}`)
    console.log(`    Delivered: ${row.delivered_in_period}`)
    console.log(`    Sold: ${row.sold_in_period}`)
    console.log(`    Adjustments: ${row.adjustments_in_period}`)
    console.log(`    Stock End: ${row.stock_end_period}`)
  }

  console.log('\n🎉 Migration 0008 applied successfully!')
}

run()
