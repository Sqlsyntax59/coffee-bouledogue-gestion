/**
 * Serveurs simulés pour les tests « Écran du shop » — AUCUN appel au VPS réel ni à Supabase réel.
 *
 *  - :54399  Supabase simulé (Auth : token/user/logout, REST : profiles ; le reste renvoie []).
 *  - :54398  API de disposition simulée (/coffee-api/*), fidèle au contrat COFFEE-TV-INTEGRATION.md
 *            (401, 404, 409, 422, écritures atomiques en mémoire) + page moteur TV simulée
 *            (/coffee-preview/, ?draft=1, écoute postMessage avec liste blanche d'origine, polling 10 s).
 *            Pilotage des pannes : POST /__mock/mode {"mode": "ok"|"down"|"slow"|"publish409"|"draft422"|"badtoken"}.
 *
 * Usage : node e2e/shop-tv/mock-servers.mjs   (lancé automatiquement par playwright.shop-tv.config.ts)
 */
import http from 'node:http'

const SUPA_PORT = Number(process.env.MOCK_SUPABASE_PORT || 54399)
const TV_PORT = Number(process.env.MOCK_TV_PORT || 54398)
const APP_ORIGIN = process.env.MOCK_APP_ORIGIN || 'http://localhost:3100'
export const MOCK_VPS_TOKEN = process.env.COFFEE_API_TOKEN || 'mock-vps-token-SENTINEL-7f3a'

// ----------------------------------------------------------------------------- Supabase simulé
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const USERS = {
  'e2e-supplier@test.local': { id: '00000000-0000-4000-8000-000000000001', role: 'admin', retailer_id: null },
  'e2e-retailer@test.local': { id: '00000000-0000-4000-8000-000000000002', role: 'retailer', retailer_id: '00000000-0000-4000-8000-0000000000aa' },
}
const byId = Object.fromEntries(Object.entries(USERS).map(([email, u]) => [u.id, { ...u, email }]))
const jwt = (u) =>
  `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.mocksig`
const userJson = (u) => ({
  id: u.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: u.email,
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
})
const session = (u) => ({
  access_token: jwt(u),
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: `refresh-${u.id}`,
  user: userJson(u),
})
function userFromAuth(req) {
  const h = req.headers.authorization || ''
  const tok = h.startsWith('Bearer ') ? h.slice(7) : ''
  try {
    const sub = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).sub
    return byId[sub] || null
  } catch {
    return null
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = ''
    req.on('data', (c) => (data += c))
    req.on('end', () => resolve(data))
  })
}
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, accept-profile, content-profile, prefer, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
}
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...cors, ...headers })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    if (req.method === 'OPTIONS') return send(res, 204)
    if (url.pathname === '/auth/v1/token') {
      const body = JSON.parse((await readBody(req)) || '{}')
      if (url.searchParams.get('grant_type') === 'password') {
        const u = USERS[body.email]
        if (!u || body.password !== 'e2e-local-password') return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials' })
        return send(res, 200, session({ ...u, email: body.email }))
      }
      const id = String(body.refresh_token || '').replace('refresh-', '')
      return byId[id] ? send(res, 200, session(byId[id])) : send(res, 400, { error: 'invalid_grant' })
    }
    if (url.pathname === '/auth/v1/user') {
      const u = userFromAuth(req)
      return u ? send(res, 200, userJson(u)) : send(res, 401, { code: 401, msg: 'invalid JWT', error_code: 'bad_jwt' })
    }
    if (url.pathname === '/auth/v1/logout') return send(res, 204)
    if (url.pathname.startsWith('/rest/v1/profiles')) {
      const m = /eq\.([0-9a-f-]+)/.exec(url.searchParams.get('user_id') || '')
      const u = m && byId[m[1]]
      const row = u ? { role: u.role, retailer_id: u.retailer_id, user_id: u.id } : null
      const single = (req.headers.accept || '').includes('vnd.pgrst.object')
      if (single) return row ? send(res, 200, row) : send(res, 406, { code: 'PGRST116', message: 'no rows' })
      return send(res, 200, row ? [row] : [])
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const single = (req.headers.accept || '').includes('vnd.pgrst.object')
      return single ? send(res, 406, { code: 'PGRST116', message: 'no rows' }) : send(res, 200, [], { 'Content-Range': '0-0/0' })
    }
    send(res, 404, { error: 'mock: not found' })
  })
  .listen(SUPA_PORT, '127.0.0.1', () => console.log(`[mock] supabase on :${SUPA_PORT}`))

// ----------------------------------------------------------------------------- API de disposition simulée
const DEFAULT = [
  { id: 'fleurs', column: 0, order: 0, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'pre-roules', column: 1, order: 1, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'resines', column: 2, order: 2, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'huiles', column: 3, order: 3, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'bonbons', column: 2, order: 4, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'infusions', column: 3, order: 5, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
]
const CATEGORIES = [
  { id: 'fleurs', label: 'Fleurs' },
  { id: 'pre-roules', label: 'Pré-roulés' },
  { id: 'resines', label: 'Résines' },
  { id: 'huiles', label: 'Huiles' },
  { id: 'bonbons', label: 'Bonbons' },
  { id: 'infusions', label: 'Infusions' },
]
// Valeurs du contrat VPS (VALID_THEMES de coffee_layout_api.py)
const VALID_THEMES = ['noel', 'halloween', 'valentin', 'anniversaire', 'irlandais', 'tropical']
let tick = 0
const stamp = () => new Date(Date.UTC(2026, 10, 29, 2, 46, 0) + ++tick * 1000).toISOString().replace('.000', '')
const clone = (x) => JSON.parse(JSON.stringify(x))
let st
function reset(withDraft = false) {
  st = {
    mode: 'ok',
    published: { version: 1, updatedAt: '2026-11-29T02:46:00Z', sections: clone(DEFAULT), theme: null },
    draft: withDraft ? { version: 1, updatedAt: '2026-11-29T02:46:00Z', sections: clone(DEFAULT), theme: null } : null,
    calls: [],
    badAuth: 0,
  }
}
reset(true)

function validate(sections) {
  if (!Array.isArray(sections) || sections.length === 0) return 'sections must be a non-empty list'
  const ids = new Set()
  for (const s of sections) {
    if (!/^[a-z0-9_-]{1,64}$/.test(s.id ?? '')) return 'invalid id'
    if (ids.has(s.id)) return `duplicate id ${s.id}`
    ids.add(s.id)
    if (!Number.isInteger(s.column) || s.column < 0 || s.column > 3) return `${s.id}: column must be 0-3`
    if (typeof s.order !== 'number') return `${s.id}: order must be a number`
    if (s.width !== undefined && s.width !== 1 && s.width !== 2) return `${s.id}: width must be 1 or 2`
    if (s.width === 2 && s.column === 3) return `${s.id}: width=2 not allowed in column 3`
    if (s.height !== undefined && s.height !== 'auto' && !(typeof s.height === 'number' && s.height >= 60 && s.height <= 4000)) return `${s.id}: bad height`
    if (s.fontScale !== undefined && !(s.fontScale >= 0.8 && s.fontScale <= 1.3)) return `${s.id}: bad fontScale`
    if (s.spacing !== undefined && !(s.spacing >= 0 && s.spacing <= 40)) return `${s.id}: bad spacing`
  }
  if (!sections.some((s) => s.visible !== false)) return 'at least one section must be visible'
  return null
}

const TV_PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Mock moteur TV</title>
<style>body{margin:0;background:#111;color:#fff;font:24px system-ui}#g{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:24px}
.s{background:#2a2a2a;border:2px solid #ff8a00;padding:16px;border-radius:12px}.s h2{margin:0}</style></head><body>
<div id="mode"></div><div id="g"></div>
<script>
const DRAFT = new URLSearchParams(location.search).get('draft') === '1';
const PREVIEW_ALLOWED_ORIGINS = [${JSON.stringify(APP_ORIGIN)}];
let LAYOUT_JSON = null, sig = '', received = 0;
document.getElementById('mode').textContent = DRAFT ? 'MODE BROUILLON' : 'MODE TV';
function applyTheme(t){ document.body.dataset.theme = t || 'none'; }
function render(sections, source){
  const s = JSON.stringify(sections); if (s === sig) return; sig = s;
  const g = document.getElementById('g'); g.innerHTML = '';
  [...sections].sort((a,b)=>a.order-b.order).filter(x=>x.visible!==false).forEach(x=>{
    const d = document.createElement('div'); d.className='s'; d.dataset.id=x.id; d.dataset.source=source;
    d.style.gridColumn = (x.column+1)+' / span '+(x.width||1); d.style.fontSize = (x.fontScale||1)+'em';
    d.innerHTML = '<h2>'+x.id+'</h2>'; g.appendChild(d);
  });
  document.body.dataset.received = String(received);
}
async function poll(){
  try { const r = await fetch(DRAFT ? 'layout.draft.json' : 'layout.json', {cache:'no-store'}); if (r.ok) { LAYOUT_JSON = await r.json(); render(LAYOUT_JSON.sections, 'file'); applyTheme(LAYOUT_JSON.theme); } } catch(e) {}
}
if (DRAFT) window.addEventListener('message', (ev) => {
  if (!PREVIEW_ALLOWED_ORIGINS.includes(ev.origin)) return;
  const m = ev.data; if (!m || m.type !== 'coffee-layout-preview' || !Array.isArray(m.sections)) return;
  received++; render(m.sections, 'message'); applyTheme(m.theme);
  if (new URLSearchParams(location.search).get('ack') !== '0') ev.source.postMessage({ type: 'coffee-layout-preview-ack' }, ev.origin);
});
poll(); setInterval(poll, 10000);
</script></body></html>`

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const p = url.pathname

    // Pilotage du mock (tests uniquement)
    if (p === '/__mock/reset') { reset(url.searchParams.get('draft') === '1'); return send(res, 200, { ok: true }) }
    if (p === '/__mock/mode') { st.mode = JSON.parse((await readBody(req)) || '{}').mode || 'ok'; return send(res, 200, { mode: st.mode }) }
    if (p === '/__mock/state') return send(res, 200, st)
    if (p === '/__mock/draft') { st.draft = JSON.parse(await readBody(req)); return send(res, 200, st.draft) }

    // Page moteur TV simulée
    if (p === '/coffee-preview/' || p === '/coffee-preview/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(TV_PAGE)
    }
    if (p === '/coffee-preview/layout.json') return send(res, 200, st.published)
    if (p === '/coffee-preview/layout.draft.json') return st.draft ? send(res, 200, st.draft) : send(res, 404, { error: 'no draft' })

    if (!p.startsWith('/coffee-api/')) return send(res, 404, { error: 'not found' })
    const route = p.slice('/coffee-api'.length)
    const authed = req.headers.authorization === `Bearer ${MOCK_VPS_TOKEN}`
    st.calls.push({ method: req.method, route, authed })

    if (st.mode === 'down') return req.socket.destroy()
    if (st.mode === 'slow') await new Promise((r) => setTimeout(r, 12_000))

    const needsAuth = route === '/layout/draft' || req.method === 'POST'
    if (needsAuth && (!authed || st.mode === 'badtoken')) { st.badAuth++; return send(res, 401, { error: 'unauthorized' }) }

    if (req.method === 'GET' && route === '/categories') return send(res, 200, { categories: CATEGORIES })
    if (req.method === 'GET' && route === '/layout/published') return send(res, 200, st.published)
    if (req.method === 'GET' && route === '/layout/draft') return st.draft ? send(res, 200, st.draft) : send(res, 404, { error: 'no draft' })
    if (req.method === 'POST' && route === '/layout/draft') {
      let body
      try { body = JSON.parse(await readBody(req)) } catch { return send(res, 400, { error: 'invalid json' }) }
      if (st.mode === 'draft422') return send(res, 422, { error: 'forced validation error' })
      const err = validate(body.sections)
      if (err) return send(res, 422, { error: err })
      const theme = body.theme === undefined ? null : body.theme
      if (theme !== null && !VALID_THEMES.includes(theme)) return send(res, 422, { error: `theme invalide: '${theme}'` })
      st.draft = { version: 1, updatedAt: stamp(), sections: body.sections, theme }
      return send(res, 200, st.draft)
    }
    if (req.method === 'POST' && route === '/layout/publish') {
      if (!st.draft || st.mode === 'publish409') return send(res, 409, { error: 'no draft' })
      st.published = { ...clone(st.draft), updatedAt: stamp() }
      return send(res, 200, st.published)
    }
    if (req.method === 'POST' && route === '/layout/restore') {
      st.published = { version: 1, updatedAt: stamp(), sections: clone(DEFAULT), theme: null }
      st.draft = clone(st.published)
      return send(res, 200, st.published)
    }
    send(res, 404, { error: 'unknown route' })
  })
  .listen(TV_PORT, '127.0.0.1', () => console.log(`[mock] coffee-api + tv on :${TV_PORT}`))
