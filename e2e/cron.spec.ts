import { test, expect } from '@playwright/test'

/**
 * Monthly reminder cron.
 *   OPS-01: authenticates with `Authorization: Bearer <CRON_SECRET>` (Vercel Cron) or `x-cron-secret`.
 *   OPS-02: a reminder whose previous attempt FAILED is retried on the next run.
 *
 * Needs CRON_SECRET in the environment (loaded from .env.local by playwright.config.ts).
 * The retry test additionally needs the server started with REMINDER_DAY_OF_MONTH=<today UTC>
 * and an invalid RESEND_API_KEY (scripts/verify-local.mjs does this): set E2E_CRON_RETRY=1.
 */
const SECRET = process.env.CRON_SECRET ?? ''
const PATH = '/api/cron/monthly-reminder'

test.describe('cron authentication (OPS-01)', () => {
  test.skip(!SECRET, 'CRON_SECRET not set')

  test('no header and wrong secrets are rejected', async ({ request }) => {
    expect((await request.get(PATH)).status()).toBe(401)
    expect((await request.get(PATH, { headers: { Authorization: 'Bearer wrong' } })).status()).toBe(401)
    expect((await request.get(PATH, { headers: { 'x-cron-secret': 'wrong' } })).status()).toBe(401)
    expect((await request.get(PATH, { headers: { Authorization: SECRET } })).status()).toBe(401) // missing "Bearer "
  })

  test('Vercel-style Bearer secret is accepted', async ({ request }) => {
    expect((await request.get(PATH, { headers: { Authorization: `Bearer ${SECRET}` } })).status()).toBe(200)
  })

  test('manual x-cron-secret header is accepted', async ({ request }) => {
    expect((await request.get(PATH, { headers: { 'x-cron-secret': SECRET } })).status()).toBe(200)
  })
})

test('failed reminders are retried on the next run (OPS-02)', async ({ request }) => {
  test.skip(!process.env.E2E_CRON_RETRY || !SECRET, 'needs E2E_CRON_RETRY=1 and a server started with the cron test env')
  const headers = { Authorization: `Bearer ${SECRET}` }
  const first = await (await request.get(PATH, { headers })).json()
  expect(first.skipped, 'REMINDER_DAY_OF_MONTH must equal today (UTC)').toBeFalsy()
  test.skip(first.failed < 1, 'no reminder failed on the first run (no retailer missing a report)')
  const second = await (await request.get(PATH, { headers })).json()
  expect(second.retried).toBeGreaterThanOrEqual(first.failed)
  expect(second.inserted).toBe(0)
})
