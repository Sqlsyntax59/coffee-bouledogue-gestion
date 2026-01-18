/**
 * Cleanup test data before running workflow tests
 */

import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'
dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

async function run() {
  console.log('🧹 Cleaning up test data...\n')

  try {
    // Delete stock movements (cascade will handle related data)
    const { error: mvtErr } = await admin
      .from('stock_movements')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000') // Delete all

    if (mvtErr) console.error('Error cleaning movements:', mvtErr.message)
    else console.log('✅ stock_movements cleaned')

    // Delete sales reports (cascade will delete items)
    const { error: salesErr } = await admin
      .from('sales_reports')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')

    if (salesErr) console.error('Error cleaning sales:', salesErr.message)
    else console.log('✅ sales_reports cleaned')

    // Delete consignment items
    const { error: ciErr } = await admin
      .from('consignment_items')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')

    if (ciErr) console.error('Error cleaning consignment_items:', ciErr.message)
    else console.log('✅ consignment_items cleaned')

    // Delete consignments
    const { error: consErr } = await admin
      .from('consignments')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')

    if (consErr) console.error('Error cleaning consignments:', consErr.message)
    else console.log('✅ consignments cleaned')

    console.log('\n🎉 Cleanup complete! Ready for fresh tests.')
  } catch (err: any) {
    console.error('❌ Cleanup failed:', err.message)
    process.exit(1)
  }
}

run()
