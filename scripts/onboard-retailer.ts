/**
 * ONBOARD RETAILER — Crée un compte retailer prêt à l'emploi
 * Idempotent — relançable sans erreur
 *
 * Usage :
 *   npm run onboard -- --name "Tabac du Centre" --email "contact@tabac-centre.fr"
 *   npm run onboard -- --name "Tabac du Centre" --email "contact@tabac-centre.fr" --password "MonMdp123"
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'

// ---------------------------------------------------------------------------
// ENV
// ---------------------------------------------------------------------------

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

// ---------------------------------------------------------------------------
// PARSE ARGS
// ---------------------------------------------------------------------------

function parseArgs(): { name: string; email: string; password: string } {
  const args = process.argv.slice(2)
  let name = ''
  let email = ''
  let password = ''

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--name' && args[i + 1]) name = args[++i]
    if (args[i] === '--email' && args[i + 1]) email = args[++i]
    if (args[i] === '--password' && args[i + 1]) password = args[++i]
  }

  if (!name || !email) {
    console.error('Usage: npm run onboard -- --name "Nom Commerce" --email "email@example.com" [--password "xxx"]')
    process.exit(1)
  }

  if (!password) {
    password = crypto.randomBytes(6).toString('base64url') // 8 chars, URL-safe
  }

  return { name, email: email.toLowerCase(), password }
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

async function findUserByEmail(email: string) {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 500 })
  if (error) throw error
  return data.users.find(u => (u.email ?? '').toLowerCase() === email.toLowerCase()) ?? null
}

async function createOrGetUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true
  })

  if (!error && data?.user) return { user: data.user, created: true }

  const msg = String((error as any)?.message ?? '').toLowerCase()
  if (msg.includes('already been registered') || msg.includes('email exists')) {
    const existing = await findUserByEmail(email)
    if (!existing) throw new Error(`User exists but not found: ${email}`)
    return { user: existing, created: false }
  }

  throw error
}

async function ensureRetailer(name: string) {
  const { data: existing } = await admin
    .from('retailers')
    .select('id, name')
    .eq('name', name)
    .limit(1)

  if (existing && existing.length === 1) return { retailer: existing[0], created: false }

  const { data: inserted, error } = await admin
    .from('retailers')
    .insert({ name, is_active: true })
    .select('id, name')
    .single()

  if (error) throw error
  return { retailer: inserted!, created: true }
}

async function ensureProfile(userId: string, retailerId: string) {
  const { error } = await admin.from('profiles').upsert({
    user_id: userId,
    role: 'retailer',
    retailer_id: retailerId
  })
  if (error) throw error
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------

async function run() {
  const { name, email, password } = parseArgs()

  console.log('=== ONBOARD RETAILER ===\n')
  console.log(`  Nom     : ${name}`)
  console.log(`  Email   : ${email}`)
  console.log('')

  // 1) Auth user
  const { user, created: userCreated } = await createOrGetUser(email, password)
  console.log(`[1] Auth user : ${user.id} (${userCreated ? 'CREATED' : 'EXISTING'})`)

  // 2) Retailer record
  const { retailer, created: retailerCreated } = await ensureRetailer(name)
  console.log(`[2] Retailer  : ${retailer.id} (${retailerCreated ? 'CREATED' : 'EXISTING'})`)

  // 3) Profile link
  await ensureProfile(user.id, retailer.id)
  console.log(`[3] Profile   : linked`)

  // 4) Summary
  console.log('\n' + '='.repeat(50))
  console.log('RETAILER ONBOARDED')
  console.log('='.repeat(50))
  console.log(`  Commerce : ${name}`)
  console.log(`  Email    : ${email}`)
  if (userCreated) {
    console.log(`  Password : ${password}`)
  } else {
    console.log(`  Password : (inchangé, user existant)`)
  }
  console.log(`  URL      : ${SUPABASE_URL?.replace('.supabase.co', '')}/login`)
  console.log('='.repeat(50))
}

run().catch(err => {
  console.error('\nONBOARD FAILED:', err.message ?? err)
  process.exit(1)
})
