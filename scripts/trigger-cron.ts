/**
 * Local trigger for monthly-reminder cron route.
 * Calls the Next.js API route with the CRON_SECRET header.
 *
 * Usage:
 *   npm run cron:monthly-reminder
 *
 * Requires:
 *   - Next.js dev server running (npm run dev)
 *   - .env.local with CRON_SECRET set
 *   - Optionally RESEND_API_KEY (if missing → DRY_RUN mode)
 *
 * Idempotence test: run twice — second run should show 0 inserted, all skipped.
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

const BASE_URL = process.env.APP_URL || 'http://localhost:3000'
const CRON_SECRET = process.env.CRON_SECRET

if (!CRON_SECRET) {
  console.error('Missing CRON_SECRET in .env.local')
  process.exit(1)
}

async function run() {
  console.log(`Calling ${BASE_URL}/api/cron/monthly-reminder ...\n`)

  const res = await fetch(`${BASE_URL}/api/cron/monthly-reminder`, {
    method: 'GET',
    headers: { 'x-cron-secret': CRON_SECRET! },
  })

  const body = await res.json()
  console.log(`Status: ${res.status}`)
  console.log(JSON.stringify(body, null, 2))

  if (body.skipped) {
    console.log(`\nSkipped: today is not day ${process.env.REMINDER_DAY_OF_MONTH || 4}`)
    console.log('Tip: set REMINDER_DAY_OF_MONTH to today\'s date in .env.local to test.')
  }
}

run().catch((err) => {
  console.error('Failed:', err)
  process.exit(1)
})
