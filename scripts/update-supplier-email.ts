/**
 * Script: Update Supplier Email
 * Usage: npx ts-node scripts/update-supplier-email.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

const OLD_EMAIL = 'supplier@test.local'
// New email comes from the environment: never hard-code a real address here.
const NEW_EMAIL = process.env.NEW_SUPPLIER_EMAIL
if (!NEW_EMAIL) {
  throw new Error('Set NEW_SUPPLIER_EMAIL to the new supplier email address')
}

async function run() {
  console.log('🔄 Updating supplier email...\n')
  console.log(`Old email: ${OLD_EMAIL}`)
  console.log(`New email: ${NEW_EMAIL}\n`)

  // 1. Find user by old email
  const { data: users, error: listError } = await admin.auth.admin.listUsers()

  if (listError) {
    console.error('❌ Error listing users:', listError)
    process.exit(1)
  }

  const user = users.users.find(u => u.email?.toLowerCase() === OLD_EMAIL.toLowerCase())

  if (!user) {
    console.error(`❌ User not found: ${OLD_EMAIL}`)
    process.exit(1)
  }

  console.log(`✅ User found: ${user.id}`)

  // 2. Update user email
  const { data: updatedUser, error: updateError } = await admin.auth.admin.updateUserById(
    user.id,
    {
      email: NEW_EMAIL,
      email_confirm: true // Auto-confirm the new email
    }
  )

  if (updateError) {
    console.error('❌ Error updating user:', updateError)
    process.exit(1)
  }

  console.log(`✅ Email updated successfully!`)
  console.log(`   User ID: ${updatedUser.user.id}`)
  console.log(`   New email: ${updatedUser.user.email}`)
  console.log(`   Confirmed: ${updatedUser.user.email_confirmed_at ? 'Yes' : 'No'}`)

  console.log('\n🎉 DONE - You can now login with:', NEW_EMAIL)
  console.log('   Password: unchanged')
}

run().catch(err => {
  console.error('🔥 FAILED')
  console.error(err)
  process.exit(1)
})
