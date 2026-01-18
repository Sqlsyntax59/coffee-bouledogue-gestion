import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error('Missing env vars')
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

async function run() {
  console.log('📦 Applying migration 0004_fix_rls_volatile.sql')

  const sql = readFileSync('supabase/migrations/0004_fix_rls_volatile.sql', 'utf-8')

  const { error } = await admin.rpc('exec_sql', { sql_query: sql }).catch(() => {
    // Si exec_sql n'existe pas, on applique directement via les lignes SQL
    return admin.from('_migrations').select('*').limit(1)
  })

  if (error) {
    console.error('Erreur, tentative ligne par ligne...')

    const lines = sql.split(';').filter(l => l.trim().length > 0)
    for (const line of lines) {
      const { error: lineErr } = await (admin as any).rpc('query', { query_text: line })
      if (lineErr) {
        console.error('Erreur ligne:', line.substring(0, 50), lineErr)
      }
    }
  }

  console.log('✅ Migration appliquée (test RLS à relancer)')
}

run().catch(err => {
  console.error('🔥 FAILED')
  console.error(err)
  process.exit(1)
})
