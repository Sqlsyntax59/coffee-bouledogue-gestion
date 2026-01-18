/**
 * Diagnostic approfondi de is_supplier()
 */
import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

async function diagnose() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

  // Login
  const { data: authData, error: authError } = await client.auth.signInWithPassword({
    email: 'supplier@test.local',
    password: 'password123'
  })

  if (authError) throw authError

  console.log('🔍 Auth user_id:', authData.user?.id)

  // Check profile
  const { data: profile } = await client.from('profiles').select('*').single()
  console.log('📋 Profile:', profile)

  // Test is_supplier via RPC
  const { data: isSupp1, error: err1 } = await client.rpc('is_supplier')
  console.log('\n🧪 RPC is_supplier():', isSupp1, err1)

  // Test direct query with same logic
  const { data: directTest } = await client
    .from('profiles')
    .select('role')
    .eq('user_id', authData.user!.id)
    .eq('role', 'admin')

  console.log('🔎 Direct query (role=admin, user_id=auth):', directTest)
}

diagnose()
