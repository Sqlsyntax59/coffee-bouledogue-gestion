import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { timingSafeEqual } from 'crypto'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const cronSecret = process.env.CRON_SECRET
const resendApiKey = process.env.RESEND_API_KEY
const reminderFromEmail = process.env.REMINDER_FROM_EMAIL || 'Depot Supervision <no-reply@example.com>'
function getAppUrl(): string {
  const url = process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL
  if (!url) throw new Error('Missing APP_URL or NEXT_PUBLIC_SITE_URL env var')
  return url
}
const reminderDay = parseInt(process.env.REMINDER_DAY_OF_MONTH || '4', 10)

const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

function getTargetPeriod(): { label: string; firstDay: string; nextMonth: string } {
  const now = new Date()
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth() // 0-indexed, current month
  // Previous month
  const prevDate = new Date(Date.UTC(year, month - 1, 1))
  const prevYear = prevDate.getUTCFullYear()
  const prevMonth = prevDate.getUTCMonth()
  const label = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}`
  const firstDay = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}-01`
  const nextMonthDate = new Date(Date.UTC(prevYear, prevMonth + 1, 1))
  const nextMonth = `${nextMonthDate.getUTCFullYear()}-${String(nextMonthDate.getUTCMonth() + 1).padStart(2, '0')}-01`
  return { label, firstDay, nextMonth }
}

async function sendEmail(to: string, retailerName: string, period: string): Promise<void> {
  const monthNames = [
    'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
  ]
  const [y, m] = period.split('-')
  const monthLabel = `${monthNames[parseInt(m, 10) - 1]} ${y}`

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: reminderFromEmail,
      to: [to],
      subject: `Rappel : déclaration de ventes ${monthLabel} manquante`,
      html: `
        <p>Bonjour <strong>${retailerName}</strong>,</p>
        <p>Nous n'avons pas encore reçu votre déclaration de ventes pour le mois de <strong>${monthLabel}</strong>.</p>
        <p>Merci de la soumettre dès que possible via votre espace :</p>
        <p><a href="${getAppUrl()}/retailer/sales-report" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px;">Faire ma déclaration</a></p>
        <p>Cordialement,<br/>Depot Supervision</p>
      `,
    }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Resend ${res.status}: ${body}`)
  }
}

export async function GET(request: NextRequest) {
  // Auth guard — constant-time comparison to prevent timing attacks.
  // Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; manual triggers
  // (scripts/trigger-cron.ts) use the `x-cron-secret` header. Accept both.
  const bearer = request.headers.get('authorization')
  const secret = request.headers.get('x-cron-secret')
    || (bearer?.startsWith('Bearer ') ? bearer.slice(7) : '')
  if (!cronSecret || secret.length !== cronSecret.length
      || !timingSafeEqual(Buffer.from(secret), Buffer.from(cronSecret))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Day-of-month gate
  const today = new Date().getUTCDate()
  if (today !== reminderDay) {
    console.info(JSON.stringify({ event: 'cron_skip', day: today, expected: reminderDay }))
    return NextResponse.json({ skipped: true, reason: `day=${today}, expected=${reminderDay}` })
  }

  const { label: targetPeriod, firstDay, nextMonth } = getTargetPeriod()
  const dryRun = !resendApiKey

  // Find active retailers missing a sales_report for the target period
  // service_role bypasses RLS — we can join auth.users
  const { data: missingRetailers, error: queryErr } = await adminClient.rpc('get_missing_report_retailers', {
    p_period_start: firstDay,
    p_period_end: nextMonth,
  })

  // Fallback: raw query if RPC doesn't exist yet
  let retailers: { retailer_id: string; name: string; email: string }[]
  if (queryErr || !missingRetailers) {
    // Direct query via service role
    const { data, error } = await adminClient
      .from('retailers')
      .select('id, name, profiles(user_id)')
      .eq('is_active', true)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    // Get all retailer IDs that DO have a report for this period
    const { data: existingReports } = await adminClient
      .from('sales_reports')
      .select('retailer_id')
      .gte('period_start', firstDay)
      .lt('period_start', nextMonth)

    const reportedIds = new Set((existingReports || []).map((r: { retailer_id: string }) => r.retailer_id))

    // Filter to missing retailers, resolve emails
    const missingData = (data || []).filter((r: { id: string }) => !reportedIds.has(r.id))

    // Resolve emails from auth.users via admin API
    retailers = []
    for (const r of missingData) {
      const profiles = (r as { id: string; name: string; profiles: { user_id: string }[] }).profiles
      if (!profiles || profiles.length === 0) continue
      const userId = profiles[0].user_id
      const { data: userData } = await adminClient.auth.admin.getUserById(userId)
      if (userData?.user?.email) {
        retailers.push({ retailer_id: r.id, name: (r as { name: string }).name, email: userData.user.email })
      }
    }
  } else {
    retailers = missingRetailers
  }

  const counts = { scanned: retailers.length, inserted: 0, sent: 0, dry_run: 0, failed: 0, skipped: 0, retried: 0 }

  for (const r of retailers) {
    try {
      // Idempotence gate: attempt INSERT
      const { error: insertErr } = await adminClient
        .from('reminder_logs')
        .insert({
          retailer_id: r.retailer_id,
          period: targetPeriod,
          reminder_type: 'MONTHLY_MISSING_REPORT',
          status: dryRun ? 'DRY_RUN' : 'SENT',
        })

      if (insertErr) {
        // UNIQUE violation = already processed, unless the previous attempt FAILED
        if (insertErr.code === '23505') {
          const { data: existing } = await adminClient
            .from('reminder_logs')
            .select('status')
            .eq('retailer_id', r.retailer_id)
            .eq('period', targetPeriod)
            .eq('reminder_type', 'MONTHLY_MISSING_REPORT')
            .maybeSingle()

          if (dryRun || existing?.status !== 'FAILED') {
            counts.skipped++
            continue
          }

          // Retry a previously failed reminder
          counts.retried++
          try {
            await sendEmail(r.email, r.name, targetPeriod)
            await adminClient
              .from('reminder_logs')
              .update({ status: 'SENT', error: null })
              .eq('retailer_id', r.retailer_id)
              .eq('period', targetPeriod)
              .eq('reminder_type', 'MONTHLY_MISSING_REPORT')
            counts.sent++
          } catch (retryErr) {
            await adminClient
              .from('reminder_logs')
              .update({ error: (retryErr as Error).message })
              .eq('retailer_id', r.retailer_id)
              .eq('period', targetPeriod)
              .eq('reminder_type', 'MONTHLY_MISSING_REPORT')
            counts.failed++
          }
          continue
        }
        throw new Error(insertErr.message)
      }

      counts.inserted++

      if (dryRun) {
        counts.dry_run++
        continue
      }

      // Send email
      try {
        await sendEmail(r.email, r.name, targetPeriod)
        counts.sent++
      } catch (emailErr) {
        // Mark as FAILED
        await adminClient
          .from('reminder_logs')
          .update({ status: 'FAILED', error: (emailErr as Error).message })
          .eq('retailer_id', r.retailer_id)
          .eq('period', targetPeriod)
          .eq('reminder_type', 'MONTHLY_MISSING_REPORT')
        counts.failed++
      }
    } catch (err) {
      counts.failed++
    }
  }

  const summary = { event: 'cron_complete', period: targetPeriod, dry_run_mode: dryRun, ...counts }
  console.info(JSON.stringify(summary))

  return NextResponse.json(summary)
}
