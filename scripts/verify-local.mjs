#!/usr/bin/env node
/**
 * Full local validation of the release branch, on a blank local Supabase.
 *
 *   npm run verify:local              # everything
 *   npm run verify:local -- --skip-install
 *
 * Requires: Node 22-26 (24 LTS recommended), Docker running, a LOCAL .env.local.
 * Refuses to run against a non-local Supabase: it resets the database.
 * Writes a Markdown summary to test-results/verify-local-report.md.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local', quiet: true })
// A NODE_ENV copied from an .env file (e.g. "development") breaks `next build`
// (prerender of /_global-error fails). Let each tool set it itself.
delete process.env.NODE_ENV

const skipInstall = process.argv.includes('--skip-install')
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const major = Number(process.versions.node.split('.')[0])

if (major < 22 || major > 26) {
  console.error(`Node ${process.versions.node} is not supported (need 22-26, 24 LTS recommended; see .nvmrc).`)
  process.exit(2)
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(url)) {
  console.error(`Refusing to run: NEXT_PUBLIC_SUPABASE_URL is not local (${url || 'unset'}). This script resets the database.`)
  process.exit(2)
}

const env = { ...process.env }
if (process.platform === 'win32') {
  // the variable is called `Path` on Windows: reuse the existing key instead of creating `PATH`
  const docker = 'C:\\Program Files\\Docker\\Docker\\resources\\bin'
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'Path'
  if (fs.existsSync(docker)) env[pathKey] = `${env[pathKey] ?? ''};${docker}`
}

const results = []
function step(name, command, opts = {}) {
  const started = Date.now()
  process.stdout.write(`▶ ${name} ... `)
  const r = spawnSync(command, { shell: true, encoding: 'utf8', env: { ...env, ...(opts.env ?? {}) }, maxBuffer: 64 * 1024 * 1024 })
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  const ok = r.status === 0
  const summary = (opts.summarize ? opts.summarize(out) : '') || ''
  console.log(`${ok ? 'OK' : 'FAIL'} (${seconds}s) ${summary}`)
  if (!ok) console.log(out.split('\n').slice(-25).join('\n'))
  results.push({ name, ok, seconds, summary })
  return ok
}
const lastMatch = (re) => (out) => { const m = [...out.matchAll(re)].pop(); return m ? m[0].trim() : '' }

async function waitForServer(base, timeoutMs = 90_000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try { const r = await fetch(`${base}/login`); if (r.status === 200) return true } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000))
  }
  return false
}

let server
function stopServer() {
  if (!server?.pid) return
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${server.pid} /t /f`, { shell: true })
  else try { process.kill(-server.pid) } catch { /* already gone */ }
}

;(async () => {
  console.log(`verify:local on Node ${process.versions.node}\n`)

  if (!skipInstall) step('npm ci (reproducible install)', 'npm ci', { summarize: lastMatch(/added \d+ packages[^\n]*/g) })
  step('typecheck', 'npm run typecheck')
  step('production build', 'npm run build', { summarize: lastMatch(/Compiled successfully[^\n]*/g) })
  step('playwright browsers', 'npx playwright install chromium')

  step('supabase start', 'npx --yes supabase start')
  step('migrations from scratch (db reset)', 'npx --yes supabase db reset')
  step('seed:local', 'npm run seed:local', { summarize: lastMatch(/SEED E2E — DONE[^\n]*/g) })

  step('migration tests', 'npx ts-node scripts/migration-tests.ts', { summarize: lastMatch(/DONE: [^\n]*/g) })
  step('RLS tests', 'npx ts-node scripts/rls-tests.ts', { summarize: lastMatch(/TOUS LES TESTS RLS[^\n]*/g) })
  step('concurrency tests', 'npx ts-node scripts/concurrency-tests.ts', { summarize: lastMatch(/DONE: [^\n]*/g) })
  step('ledger / RPC regression tests', 'npx ts-node scripts/ledger-tests.ts', { summarize: lastMatch(/DONE: [^\n]*/g) })
  step('pricing / settlement tests (BIZ-03)', 'npx ts-node scripts/pricing-tests.ts', { summarize: lastMatch(/DONE: [^\n]*/g) })
  step('adjustment approval tests (BIZ-02)', 'npx ts-node scripts/biz02-tests.ts', { summarize: lastMatch(/DONE: [^\n]*/g) })

  // Production server (next start) with the cron test environment. Port 3000 must be free,
  // otherwise the tests would silently run against another (possibly stale) server.
  const portBusy = await fetch('http://localhost:3000/login').then(() => true, () => false)
  if (portBusy) {
    results.push({ name: 'port 3000 free', ok: false, seconds: '-', summary: 'another server already answers on :3000' })
    console.log('▶ port 3000 free ... FAIL (another server already answers on :3000; stop it and rerun)')
    fs.mkdirSync('test-results', { recursive: true })
    process.exit(1)
  }
  const utcDay = String(new Date().getUTCDate())
  const serverEnv = { ...env, REMINDER_DAY_OF_MONTH: utcDay, RESEND_API_KEY: 're_invalid_local_test_key', PORT: '3000', NODE_ENV: 'production' }
  server = spawn(process.execPath, [path.join('node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', '3000'], { env: serverEnv, stdio: 'ignore', detached: process.platform !== 'win32' })
  const up = await waitForServer('http://localhost:3000')
  results.push({ name: 'production server (next start)', ok: up, seconds: '-', summary: up ? 'http://localhost:3000' : 'did not start' })
  console.log(`▶ production server (next start) ... ${up ? 'OK' : 'FAIL'}`)

  if (up) {
    step(
      'playwright (E2E, API, cron, security, responsive)',
      'npx playwright test --reporter=list',
      { env: { PW_EXTERNAL_SERVER: '1', E2E_CRON_RETRY: '1' }, summarize: lastMatch(/\d+ passed[^\n]*/g) }
    )
  }
  stopServer()

  step('dependency audit (no high/critical)', 'npm audit --audit-level=high', { summarize: lastMatch(/\d+ (moderate|low)[^\n]*/g) })

  const failed = results.filter((r) => !r.ok)
  const md = [
    '# verify:local report',
    '',
    `Node ${process.versions.node} · ${new Date().toISOString()} · Supabase ${url}`,
    '',
    '| Step | Result | Time | Detail |',
    '|------|--------|------|--------|',
    ...results.map((r) => `| ${r.name} | ${r.ok ? 'PASS' : '**FAIL**'} | ${r.seconds}s | ${r.summary ?? ''} |`),
    '',
    failed.length === 0 ? '**All steps passed.**' : `**${failed.length} step(s) failed.**`,
    '',
  ].join('\n')
  fs.mkdirSync('test-results', { recursive: true })
  fs.writeFileSync(path.join('test-results', 'verify-local-report.md'), md)
  console.log(`\n${md}`)
  process.exit(failed.length === 0 ? 0 : 1)
})().catch((err) => { stopServer(); console.error(err); process.exit(1) })
