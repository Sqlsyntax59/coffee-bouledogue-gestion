import dotenv from 'dotenv'
import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'
dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

async function run() {
  console.log('📝 Applying migration 0009 (sales reports delete policy)...\n')

  const sql = readFileSync('./supabase/migrations/0009_sales_reports_delete_policy.sql', 'utf-8')

  const { error } = await admin.rpc('exec_sql' as any, { sql_query: sql } as any).maybeSingle()

  if (error) {
    console.error('❌ Failed:', error.message)
    console.log('\nApply manually in Supabase SQL Editor:')
    console.log(sql)
    process.exit(1)
  }

  console.log('✅ Migration 0009 applied successfully!')
  console.log('✅ Retailers can now delete their own sales reports')
}

run()
