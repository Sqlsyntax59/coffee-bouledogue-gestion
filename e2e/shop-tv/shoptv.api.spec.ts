import { test, expect, type APIRequestContext } from '@playwright/test'

/**
 * Routes /api/shop-tv/* contre les serveurs simulés (Supabase + VPS). Aucune requête vers le VPS réel.
 */
const MOCK_TV = 'http://127.0.0.1:54398'
const MOCK_SUPA = 'http://127.0.0.1:54399'
const SENTINEL = process.env.MOCK_VPS_TOKEN || 'mock-vps-token-SENTINEL-7f3a'

const DEFAULT = [
  { id: 'fleurs', column: 0, order: 0, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'pre-roules', column: 1, order: 1, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'resines', column: 2, order: 2, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'huiles', column: 3, order: 3, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'bonbons', column: 2, order: 4, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'infusions', column: 3, order: 5, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
]

async function login(request: APIRequestContext, email: string) {
  const r = await request.post(`${MOCK_SUPA}/auth/v1/token?grant_type=password`, { data: { email, password: 'e2e-local-password' } })
  return (await r.json()).access_token as string
}
const mock = {
  reset: (r: APIRequestContext, draft = true) => r.post(`${MOCK_TV}/__mock/reset${draft ? '?draft=1' : ''}`),
  mode: (r: APIRequestContext, mode: string) => r.post(`${MOCK_TV}/__mock/mode`, { data: { mode } }),
  state: async (r: APIRequestContext) => (await r.get(`${MOCK_TV}/__mock/state`)).json(),
}

let admin = ''
let retailer = ''
const auth = (t?: string): Record<string, string> => (t ? { Authorization: `Bearer ${t}` } : {})

test.beforeAll(async ({ request }) => {
  admin = await login(request, 'e2e-supplier@test.local')
  retailer = await login(request, 'e2e-retailer@test.local')
})
test.beforeEach(async ({ request }) => {
  await mock.reset(request)
})

const ROUTES = [
  ['GET', '/api/shop-tv/state'],
  ['POST', '/api/shop-tv/draft'],
  ['POST', '/api/shop-tv/publish'],
  ['POST', '/api/shop-tv/restore'],
] as const

test.describe('authentification et rôle (vérifiés côté serveur)', () => {
  for (const [method, path] of ROUTES) {
    test(`${method} ${path} : non connecté 401, jeton invalide 401, buraliste 403`, async ({ request }) => {
      const call = (t?: string) => request.fetch(path, { method, headers: auth(t), data: method === 'POST' ? { sections: DEFAULT, confirm: 'restore' } : undefined })
      expect((await call()).status()).toBe(401)
      expect((await call('garbage')).status()).toBe(401)
      expect((await call(retailer)).status()).toBe(403)
    })
  }

  test('aucune écriture n’atteint le VPS pour un utilisateur non autorisé', async ({ request }) => {
    await request.post('/api/shop-tv/publish', { headers: auth(retailer), data: { sections: DEFAULT } })
    await request.post('/api/shop-tv/restore', { headers: auth(), data: { confirm: 'restore' } })
    expect((await mock.state(request)).calls).toHaveLength(0)
  })
})

test.describe('fournisseur autorisé', () => {
  test('state : catégories, publié, brouillon, configuration — sans le jeton VPS', async ({ request }) => {
    const r = await request.get('/api/shop-tv/state', { headers: auth(admin) })
    expect(r.status()).toBe(200)
    expect(r.headers()['cache-control']).toContain('no-store')
    const text = await r.text()
    expect(text).not.toContain(SENTINEL)
    const body = JSON.parse(text)
    expect(body.categories.map((c: { id: string }) => c.id)).toEqual(['fleurs', 'pre-roules', 'resines', 'huiles', 'bonbons', 'infusions'])
    expect(body.published.sections).toHaveLength(6)
    expect(body.published.updatedAt).toBe('2026-11-29T02:46:00Z')
    expect(body.draftRevision).toMatch(/^t:/)
    expect(body.api).toMatchObject({ reachable: true, problems: [] })
    expect(body.config).toMatchObject({ phase: 'isolated', origin: MOCK_TV, sheetsUrl: expect.stringContaining('docs.google.com') })
    expect(body.config.draftUrl).toContain('draft=1')
    // Le serveur a bien transmis le jeton au VPS (lecture du brouillon authentifiée)
    const calls = (await mock.state(request)).calls
    expect(calls.find((c: { route: string }) => c.route === '/layout/draft').authed).toBe(true)
  })

  test('brouillon absent (404 VPS) : pas une panne', async ({ request }) => {
    await mock.reset(request, false)
    const body = await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()
    expect(body.draft).toBeNull()
    expect(body.api.problems).toEqual([])
  })

  test('enregistrer un brouillon ne modifie pas la disposition publiée', async ({ request }) => {
    const base = (await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()).draftRevision
    const sections = DEFAULT.map((s) => (s.id === 'bonbons' ? { ...s, visible: false } : s))
    const r = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections, baseRevision: base } })
    expect(r.status()).toBe(200)
    const st = await mock.state(request)
    expect(st.draft.sections.find((s: { id: string }) => s.id === 'bonbons').visible).toBe(false)
    expect(st.published.sections.every((s: { visible: boolean }) => s.visible)).toBe(true)
    expect(st.calls.some((c: { route: string }) => c.route === '/layout/publish')).toBe(false)
  })

  test('publier : brouillon, vérification, publish, relecture', async ({ request }) => {
    const base = (await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()).draftRevision
    const sections = DEFAULT.map((s) => (s.id === 'fleurs' ? { ...s, width: 2, fontScale: 1.2 } : s))
    const r = await request.post('/api/shop-tv/publish', { headers: auth(admin), data: { sections, baseRevision: base } })
    expect(r.status()).toBe(200)
    const body = await r.json()
    expect(body.published.sections.find((s: { id: string }) => s.id === 'fleurs')).toMatchObject({ width: 2, fontScale: 1.2 })
    const routes = (await mock.state(request)).calls.map((c: { method: string; route: string }) => `${c.method} ${c.route}`)
    expect(routes.slice(-5)).toEqual(['GET /layout/draft', 'POST /layout/draft', 'GET /layout/draft', 'POST /layout/publish', 'GET /layout/published'])
  })

  test('restaurer : confirmation explicite exigée côté serveur', async ({ request }) => {
    expect((await request.post('/api/shop-tv/restore', { headers: auth(admin), data: {} })).status()).toBe(400)
    expect((await request.post('/api/shop-tv/restore', { headers: auth(admin), data: { confirm: true } })).status()).toBe(400)
    expect((await mock.state(request)).calls.some((c: { route: string }) => c.route === '/layout/restore')).toBe(false)
    const r = await request.post('/api/shop-tv/restore', { headers: auth(admin), data: { confirm: 'restore' } })
    expect(r.status()).toBe(200)
    expect((await r.json()).published.sections).toHaveLength(6)
  })
})

test.describe('validation et erreurs', () => {
  test('422 local : width=2 en colonne 3, aucune écriture envoyée au VPS', async ({ request }) => {
    const sections = DEFAULT.map((s) => (s.id === 'huiles' ? { ...s, width: 2 } : s))
    const r = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections } })
    expect(r.status()).toBe(422)
    expect((await r.json()).details.join()).toContain('dernière colonne')
    expect((await mock.state(request)).calls).toHaveLength(0)
  })

  test('422 local : aucune section visible / champs hors bornes', async ({ request }) => {
    const hidden = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT.map((s) => ({ ...s, visible: false })) } })
    expect(hidden.status()).toBe(422)
    const font = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT.map((s) => ({ ...s, fontScale: 2 })) } })
    expect(font.status()).toBe(422)
  })

  test('400/415 : corps invalide', async ({ request }) => {
    expect((await request.post('/api/shop-tv/draft', { headers: { ...auth(admin), 'Content-Type': 'text/plain' }, data: 'x' })).status()).toBe(415)
    expect((await request.post('/api/shop-tv/draft', { headers: { ...auth(admin), 'Content-Type': 'application/json' }, data: '{bad' })).status()).toBe(400)
    expect((await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT, force: 'yes' } })).status()).toBe(400)
  })

  test('422 renvoyé par le VPS : message compréhensible', async ({ request }) => {
    await mock.mode(request, 'draft422')
    const r = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT, baseRevision: null, force: true } })
    expect(r.status()).toBe(422)
    expect(await r.json()).toMatchObject({ error: 'Disposition refusée par le VPS', detail: 'forced validation error' })
  })

  test('409 renvoyé par le VPS sur publish', async ({ request }) => {
    await mock.mode(request, 'publish409')
    const r = await request.post('/api/shop-tv/publish', { headers: auth(admin), data: { sections: DEFAULT, force: true } })
    expect(r.status()).toBe(409)
    expect((await r.json()).error).toContain('Aucun brouillon')
  })

  test('409 conflit : brouillon modifié ailleurs depuis le chargement', async ({ request }) => {
    const base = (await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()).draftRevision
    // Modification concurrente (autre appareil)
    await request.post(`${MOCK_TV}/__mock/draft`, { data: { version: 1, updatedAt: '2026-11-29T09:00:00Z', sections: DEFAULT.map((s) => ({ ...s, spacing: 8 })) } })
    const mine = DEFAULT.map((s) => (s.id === 'fleurs' ? { ...s, fontScale: 1.1 } : s))
    const r = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: mine, baseRevision: base } })
    expect(r.status()).toBe(409)
    const body = await r.json()
    expect(body.code).toBe('draft_conflict')
    expect(body.remoteRevision).toBe('t:2026-11-29T09:00:00Z')
    // force=true écrase
    const forced = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: mine, baseRevision: base, force: true } })
    expect(forced.status()).toBe(200)
  })

  test('timeout du VPS : 504 en moins de 12 s', async ({ request }) => {
    test.setTimeout(40_000)
    await mock.mode(request, 'slow')
    const t0 = Date.now()
    const r = await request.get('/api/shop-tv/state', { headers: auth(admin), timeout: 30_000 })
    expect(Date.now() - t0).toBeLessThan(11_500)
    const body = await r.json()
    expect(body.api.reachable).toBe(false)
    expect(body.api.problems.join()).toContain('délai dépassé')
    const w = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT, force: true }, timeout: 30_000 })
    expect(w.status()).toBe(504)
  })

  test('VPS indisponible : 502 et état « injoignable »', async ({ request }) => {
    await mock.mode(request, 'down')
    const s = await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()
    expect(s.api.reachable).toBe(false)
    const w = await request.post('/api/shop-tv/publish', { headers: auth(admin), data: { sections: DEFAULT, force: true } })
    expect(w.status()).toBe(502)
    expect((await w.json()).error).toContain('injoignable')
  })

  test('jeton serveur refusé par le VPS : 502 (pas 401 : la session utilisateur reste valide), sans fuite du jeton', async ({ request }) => {
    await mock.mode(request, 'badtoken')
    const w = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT, force: true } })
    expect(w.status()).toBe(502)
    const text = await w.text()
    expect(text).toContain('jeton serveur')
    expect(text).not.toContain(SENTINEL)
  })
})

test.describe('absence d’exposition du jeton', () => {
  test('ni la page, ni les bundles JavaScript, ni les réponses ne contiennent le jeton VPS', async ({ request }) => {
    const html = await (await request.get('/supplier/shop-tv', { maxRedirects: 0 })).text()
    expect(html).not.toContain(SENTINEL)
    const login = await (await request.get('/login')).text()
    const scripts = [...new Set([...login.matchAll(/src="(\/_next\/[^"]+\.js)"/g)].map((m) => m[1]))]
    expect(scripts.length).toBeGreaterThan(0)
    for (const src of scripts) {
      const js = await (await request.get(src)).text()
      expect(js, src).not.toContain(SENTINEL)
      expect(js, src).not.toContain('COFFEE_API_TOKEN')
    }
  })
})

test.describe('thème de fond (mission 4)', () => {
  test('brouillon avec thème : enregistré, publié inchangé, renvoyé par state', async ({ request }) => {
    const base = (await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()).draftRevision
    const r = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT, theme: 'noel', baseRevision: base } })
    expect(r.status()).toBe(200)
    expect((await r.json()).draft.theme).toBe('noel')
    const st = await mock.state(request)
    expect(st.draft.theme).toBe('noel')
    expect(st.published.theme).toBeNull()
    const state = await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()
    expect(state.draft.theme).toBe('noel')
    expect(state.published.theme).toBeNull()
  })

  test('thème inconnu : 422 local, aucune écriture vers le VPS', async ({ request }) => {
    const r = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT, theme: 'martien', force: true } })
    expect(r.status()).toBe(422)
    expect((await mock.state(request)).calls).toHaveLength(0)
  })

  test('un changement de thème seul suffit à détecter une modification concurrente', async ({ request }) => {
    const base = (await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()).draftRevision
    await request.post(`${MOCK_TV}/__mock/draft`, { data: { version: 1, updatedAt: '2026-11-29T22:00:00Z', sections: DEFAULT, theme: 'halloween' } })
    const r = await request.post('/api/shop-tv/draft', { headers: auth(admin), data: { sections: DEFAULT, theme: 'noel', baseRevision: base } })
    expect(r.status()).toBe(409)
  })

  test('publier recopie le thème ; restaurer le remet à null', async ({ request }) => {
    const base = (await (await request.get('/api/shop-tv/state', { headers: auth(admin) })).json()).draftRevision
    const p = await request.post('/api/shop-tv/publish', { headers: auth(admin), data: { sections: DEFAULT, theme: 'tropical', baseRevision: base } })
    expect(p.status()).toBe(200)
    expect((await p.json()).published.theme).toBe('tropical')
    expect((await mock.state(request)).published.theme).toBe('tropical')
    const r = await request.post('/api/shop-tv/restore', { headers: auth(admin), data: { confirm: 'restore' } })
    expect((await r.json()).published.theme).toBeNull()
  })
})
