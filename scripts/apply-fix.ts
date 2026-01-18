/**
 * Apply RLS VOLATILE fix to remote database
 */
import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Missing credentials')
}

async function applyFix() {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

  const sql = readFileSync('./supabase/migrations/0005_fix_rpc_security.sql', 'utf-8')

  const { error } = await client.rpc('exec_sql', { sql_query: sql })

  if (error) {
    console.log('⚠️  Cannot apply via RPC. Please apply manually in Supabase SQL Editor:')
    console.log('\n' + sql)
    process.exit(1)
  }

  console.log('✅ RPC statement_lines secured')
}

applyFix()
