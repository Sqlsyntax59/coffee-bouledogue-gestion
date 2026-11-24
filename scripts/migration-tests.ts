/**
 * MIGRATION TESTS — structural checks on the LOCAL database after `supabase db reset`.
 *
 * Runs psql inside the local Supabase Postgres container (Docker required).
 * Refuses to run unless NEXT_PUBLIC_SUPABASE_URL points to localhost / 127.0.0.1.
 *
 * Usage: npx supabase db reset && npx ts-node scripts/migration-tests.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { execFileSync } from 'child_process'
import { readdirSync } from 'fs'
import path from 'path'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(url)) {
  throw new Error(`Refusing to run against a non-local Supabase (${url || 'unset'})`)
}

const CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_depot-supervision'

function sql(query: string): string[] {
  const out = execFileSync(
    'docker',
    ['exec', CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-F', '|', '-tA', '-c', query],
    { encoding: 'utf8' }
  )
  return out.split('\n').map((l) => l.trim()).filter(Boolean)
}

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail = '') {
  if (ok) { passed++; console.log(`✅ PASS: ${name}`) }
  else { failed++; console.log(`❌ FAIL: ${name} ${detail}`) }
}

// Functions that must stay callable by anon: RLS helpers returning false/NULL for anonymous callers
const ANON_ALLOWLIST = new Set(['is_supplier', 'my_retailer_id'])

function run() {
  console.log('🧱 MIGRATION TESTS — START\n')

  // 1. every migration file is applied
  const files = readdirSync(path.join(process.cwd(), 'supabase', 'migrations')).filter((f) => f.endsWith('.sql'))
  const applied = sql('select count(*) from supabase_migrations.schema_migrations')[0]
  check(`all ${files.length} migration files applied`, Number(applied) === files.length, `(applied=${applied})`)

  // 2. RLS enabled on every public table
  const noRls = sql(
    "select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity"
  )
  check('RLS enabled on every public table', noRls.length === 0, `(without RLS: ${noRls.join(', ')})`)

  // 3. no SECURITY DEFINER function executable by anon, except the allowlist
  const anonFns = sql(
    "select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')"
  ).filter((f) => !ANON_ALLOWLIST.has(f))
  check('no SECURITY DEFINER RPC executable by anon', anonFns.length === 0, `(${anonFns.join(', ')})`)

  // 4. every SECURITY DEFINER function pins its search_path
  const noPath = sql(
    "select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))"
  )
  check('every SECURITY DEFINER function sets search_path', noPath.length === 0, `(${noPath.join(', ')})`)

  // 5. delete_retailer_if_empty reserved to service_role
  const del = sql(
    "select has_function_privilege('authenticated', p.oid, 'EXECUTE'), has_function_privilege('service_role', p.oid, 'EXECUTE') from pg_proc p where p.proname='delete_retailer_if_empty'"
  )[0]
  check('delete_retailer_if_empty: service_role only', del === 'f|t', `(authenticated|service_role = ${del})`)

  // 6. stock view runs with the caller's rights
  const view = sql("select coalesce(array_to_string(reloptions, ','), '') from pg_class where relname='vw_current_stock'")[0] ?? ''
  check('vw_current_stock is security_invoker', view.includes('security_invoker=true'), `(reloptions=${view})`)

  // 7. ledger rows are never updated in place
  const upd = sql("select count(*) from pg_policies where tablename='stock_movements' and cmd in ('UPDATE','ALL')")[0]
  check('no UPDATE policy on stock_movements', Number(upd) === 0, `(count=${upd})`)

  // 8. legacy tables dropped by 0019
  const legacy = sql("select count(*) from pg_tables where schemaname='public' and tablename in ('stock_declarations','stock_declaration_items')")[0]
  check('legacy stock_declarations tables are gone', Number(legacy) === 0)

  console.log(`\n🧱 MIGRATION TESTS — DONE: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

run()
