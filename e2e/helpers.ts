import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type { Page } from '@playwright/test'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''

/** Security specs create and delete data with the service role: LOCAL database only. */
export function requireLocalSupabase() {
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(URL)) {
    throw new Error(`Refusing to run: NEXT_PUBLIC_SUPABASE_URL is not local (${URL || 'unset'})`)
  }
}

export function serviceClient(): SupabaseClient {
  requireLocalSupabase()
  return createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function accessToken(email: string, password: string): Promise<string> {
  requireLocalSupabase()
  const c = createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '')
  const { data, error } = await c.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`login ${email}: ${error?.message}`)
  return data.session.access_token
}

/** The in-memory rate limiter keys on x-forwarded-for: a fresh IP per request avoids cross-test 429s. */
export function randomIp(): string {
  const n = () => Math.floor(Math.random() * 250) + 1
  return `10.${n()}.${n()}.${n()}`
}

export async function loginViaUi(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.locator('input[type="email"]').waitFor({ timeout: 20_000 })
  await page.locator('input[type="email"]').fill(email)
  await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
}
