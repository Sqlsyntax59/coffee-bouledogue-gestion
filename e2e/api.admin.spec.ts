import { test, expect } from '@playwright/test'
import { RETAILER, SUPPLIER } from './credentials'
import { accessToken, randomIp, serviceClient } from './helpers'

/**
 * /api/admin/* — authentication, authorization, input validation, atomic deletion.
 * Regression coverage for ARCH-01, QUAL-01, ARCH-02 (shared requireAdmin guard).
 */
const svc = serviceClient()
let admin = ''
let retailerToken = ''

test.beforeAll(async () => {
  admin = await accessToken(SUPPLIER.email, SUPPLIER.password)
  retailerToken = await accessToken(RETAILER.email, RETAILER.password)
})

const headers = (token?: string) => ({
  'Content-Type': 'application/json',
  'x-forwarded-for': randomIp(),
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
})
const UUID0 = '11111111-1111-1111-1111-111111111111'

async function newRetailer(name: string) {
  const { data } = await svc.from('retailers').insert({ name: `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`, is_active: true }).select().single()
  return data!
}

test.describe('authentication and authorization', () => {
  for (const [method, path] of [['PATCH', 'update-retailer'], ['POST', 'create-retailer'], ['DELETE', 'delete-retailer'], ['DELETE', 'delete-product']] as const) {
    test(`${path}: no token -> 401, garbage token -> 401, retailer account -> 403`, async ({ request }) => {
      const call = (token?: string) => request.fetch(`/api/admin/${path}`, { method, headers: headers(token), data: { id: UUID0, retailer: { name: 'x' } } })
      expect((await call()).status()).toBe(401)
      expect((await call('garbage')).status()).toBe(401)
      expect((await call(retailerToken)).status()).toBe(403)
    })
  }
})

test.describe('input validation (admin)', () => {
  test('update-retailer rejects invalid id / name / is_active, accepts a valid update', async ({ request }) => {
    const r = await newRetailer('api-update')
    const patch = (data: object) => request.patch('/api/admin/update-retailer', { headers: headers(admin), data })
    expect((await patch({ id: 'not-a-uuid', name: 'x' })).status()).toBe(400)
    expect((await patch({ id: r.id, name: '   ' })).status()).toBe(400)
    expect((await patch({ id: r.id, is_active: 'yes' })).status()).toBe(400)
    expect((await patch({ id: r.id })).status()).toBe(400)
    expect((await patch({ id: r.id, name: 'api-renamed' })).status()).toBe(200)
    expect((await svc.from('retailers').select('name').eq('id', r.id).single()).data?.name).toBe('api-renamed')
    await svc.from('retailers').delete().eq('id', r.id)
  })

  test('create-retailer rejects invalid email and over-long name, creates without access', async ({ request }) => {
    const post = (data: object) => request.post('/api/admin/create-retailer', { headers: headers(admin), data })
    expect((await post({ retailer: { name: 'n' }, createAccess: true, access: { email: 'not-an-email' } })).status()).toBe(400)
    expect((await post({ retailer: { name: 'x'.repeat(201) } })).status()).toBe(400)
    expect((await post({ retailer: { name: '' } })).status()).toBe(400)
    const ok = await post({ retailer: { name: `api-created-${Date.now()}` }, createAccess: false })
    expect(ok.status()).toBe(200)
    await svc.from('retailers').delete().eq('id', (await ok.json()).retailer.id)
  })

  test('delete-product rejects an invalid id', async ({ request }) => {
    const res = await request.delete('/api/admin/delete-product', { headers: headers(admin), data: { id: 'nope' } })
    expect(res.status()).toBe(400)
  })
})

test.describe('atomic retailer deletion (ARCH-02)', () => {
  test('refuses a retailer that has a consignment and keeps it', async ({ request }) => {
    const r = await newRetailer('api-del-data')
    await svc.from('consignments').insert({ retailer_id: r.id, status: 'DRAFT' })
    const res = await request.delete('/api/admin/delete-retailer', { headers: headers(admin), data: { id: r.id } })
    expect(res.status()).toBe(400)
    expect((await res.json()).error).toContain('livraisons')
    expect((await svc.from('retailers').select('id').eq('id', r.id).maybeSingle()).data).not.toBeNull()
  })

  test('deletes an empty retailer with its profile and Auth user', async ({ request }) => {
    const r = await newRetailer('api-del-empty')
    const { data: u } = await svc.auth.admin.createUser({ email: `del-${Date.now()}@test.local`, password: 'e2e-local-password', email_confirm: true })
    await svc.from('profiles').insert({ user_id: u.user!.id, role: 'retailer', retailer_id: r.id })
    const res = await request.delete('/api/admin/delete-retailer', { headers: headers(admin), data: { id: r.id } })
    expect(res.status()).toBe(200)
    expect((await svc.from('retailers').select('id').eq('id', r.id).maybeSingle()).data).toBeNull()
    expect((await svc.from('profiles').select('user_id').eq('user_id', u.user!.id).maybeSingle()).data).toBeNull()
    expect((await svc.auth.admin.getUserById(u.user!.id)).data.user).toBeNull()
  })

  test('unknown id -> 404, invalid id -> 400', async ({ request }) => {
    expect((await request.delete('/api/admin/delete-retailer', { headers: headers(admin), data: { id: UUID0 } })).status()).toBe(404)
    expect((await request.delete('/api/admin/delete-retailer', { headers: headers(admin), data: { id: 'x' } })).status()).toBe(400)
  })
})

test('rate limiter: the 6th request from the same IP within a minute gets 429', async ({ request }) => {
  const ip = randomIp()
  const statuses: number[] = []
  for (let i = 0; i < 6; i++) {
    const res = await request.patch('/api/admin/update-retailer', { headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip }, data: {} })
    statuses.push(res.status())
  }
  expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true)
  expect(statuses[5]).toBe(429)
})
