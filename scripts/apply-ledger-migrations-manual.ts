/**
 * Apply ledger migrations manually via Supabase client
 * Read migration files and execute via admin client
 */

import dotenv from 'dotenv'
import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'
dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE env vars')
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

async function run() {
  console.log('🚀 Applying ledger migrations via Supabase SQL Editor...\n')

  const migration0006 = readFileSync('./supabase/migrations/0006_ledger_system.sql', 'utf-8')
  const migration0007 = readFileSync('./supabase/migrations/0007_ledger_rls.sql', 'utf-8')

  console.log('📋 Migration 0006: Ledger System')
  console.log('Length:', migration0006.length, 'chars\n')

  console.log('📋 Migration 0007: Ledger RLS')
  console.log('Length:', migration0007.length, 'chars\n')

  console.log('⚠️  Please apply these migrations manually in Supabase SQL Editor:')
  console.log(`   ${SUPABASE_URL.replace('https://', 'https://supabase.com/dashboard/project/')}/sql/new\n`)

  console.log('Or copy the files:')
  console.log('  - supabase/migrations/0006_ledger_system.sql')
  console.log('  - supabase/migrations/0007_ledger_rls.sql\n')

  console.log('✅ Migration files are ready to apply')
}

run().catch(err => {
  console.error('🔥 FAILED:', err)
  process.exit(1)
})
