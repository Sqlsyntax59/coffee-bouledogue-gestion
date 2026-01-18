import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

async function run() {
  // Login as Retailer B
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

  const { data: authData, error: authError } = await client.auth.signInWithPassword({
    email: 'retailerB@test.local',
    password: 'password123'
  })

  if (authError) {
    console.error('Login failed:', authError)
    process.exit(1)
  }

  console.log('✅ Logged in as Retailer B')
  console.log('User ID:', authData.user?.id)

  // Get Retailer B's retailer_id
  const { data: profiles } = await client.from('profiles').select('retailer_id').single()
  console.log('Retailer B retailer_id:', profiles?.retailer_id)

  // Try to call RPC with a DIFFERENT retailer_id (simulating attack)
  const fakeRetailerId = '1556fc47-e38a-4ed8-b265-eec9318016a8' // This is Retailer A's ID from seed

  console.log('\n🔍 Testing RPC call with Retailer A ID (should fail)...')
  const { data, error } = await client.rpc('statement_lines', {
    p_retailer_id: fakeRetailerId,
    p_period: '2025-01'
  })

  console.log('\nRésultat:')
  console.log('- data:', data)
  console.log('- error:', error)

  if (error) {
    console.log('\n✅ SÉCURITÉ OK: Accès refusé avec erreur')
    console.log('Message:', error.message)
  } else {
    console.log('\n❌ FAILLE DE SÉCURITÉ: Retailer B a accédé aux données de Retailer A')
    console.log('Nombre de lignes retournées:', Array.isArray(data) ? data.length : 'N/A')
  }
}

run().catch(console.error)
