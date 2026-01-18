import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

async function run() {
  console.log('🔍 Checking RLS functions...\n')

  // Test is_supplier()
  const { data: supplierData, error: supplierErr } = await admin.rpc('is_supplier')
  console.log('is_supplier():', supplierData, supplierErr ? `ERROR: ${supplierErr.message}` : '✅')

  // Test my_retailer_id()
  const { data: retailerData, error: retailerErr } = await admin.rpc('my_retailer_id')
  console.log('my_retailer_id():', retailerData, retailerErr ? `ERROR: ${retailerErr.message}` : '✅')

  if (supplierErr || retailerErr) {
    console.log('\n❌ Functions have errors')
    console.log('\nACTION REQUISE:')
    console.log('1. Aller dans Supabase Dashboard → SQL Editor')
    console.log('2. Coller et exécuter le contenu de: supabase/migrations/0004_fix_rls_volatile.sql')
    process.exit(1)
  }

  console.log('\n✅ Functions OK, but might need VOLATILE fix for RLS tests')
  console.log('\nACTION REQUISE:')
  console.log('1. Aller dans Supabase Dashboard → SQL Editor')
  console.log('2. Coller et exécuter le contenu de: supabase/migrations/0004_fix_rls_volatile.sql')
}

run().catch(console.error)
