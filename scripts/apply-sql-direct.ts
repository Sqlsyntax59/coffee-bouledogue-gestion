import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { readFileSync } from 'fs'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error('Missing env vars')
}

async function run() {
  const sql = readFileSync('./supabase/migrations/0004_fix_rls_volatile.sql', 'utf-8')

  console.log('📦 Applying SQL via REST API...')

  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/exec_sql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`
    },
    body: JSON.stringify({ sql_query: sql })
  })

  if (!response.ok) {
    const text = await response.text()
    console.log('⚠️  API call failed:', response.status, text)
    console.log('\nPlease apply manually in Supabase SQL Editor:\n')
    console.log(sql)
    process.exit(1)
  }

  console.log('✅ SQL applied successfully')
}

run().catch(err => {
  console.error('🔥 FAILED')
  console.error(err)
  process.exit(1)
})
