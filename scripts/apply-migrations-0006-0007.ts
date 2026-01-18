/**
 * Apply migrations 0006 and 0007 - Ledger System
 */

import dotenv from 'dotenv'
import { readFileSync } from 'fs'
dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE env vars')
}

async function applyMigration(filename: string) {
  console.log(`\n📝 Applying ${filename}...`)
  const sql = readFileSync(`./supabase/migrations/${filename}`, 'utf-8')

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
    console.error(`❌ Failed to apply ${filename}:`, response.status, text)
    throw new Error(`Migration ${filename} failed`)
  }

  console.log(`✅ ${filename} applied successfully`)
}

async function run() {
  console.log('🚀 Applying ledger migrations...')

  try {
    await applyMigration('0006_ledger_system.sql')
    await applyMigration('0007_ledger_rls.sql')

    console.log('\n🎉 All ledger migrations applied successfully!')
  } catch (err) {
    console.error('\n🔥 Migration failed:', err)
    process.exit(1)
  }
}

run()
