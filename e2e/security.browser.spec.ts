import { test, expect } from '@playwright/test'
import { RETAILER, SUPPLIER } from './credentials'
import { loginViaUi, serviceClient } from './helpers'

/**
 * Browser-level security regressions:
 *   AUTH-01  authenticated user without a profile must not loop on redirects
 *   SEC-08   the Service Worker must not cache authenticated pages
 *   UX-02    Modal is an accessible dialog (role, focus trap, Escape, focus restore)
 *   proxy    unauthenticated access and cross-role access are redirected
 */
const svc = serviceClient()

test.describe('route protection (proxy)', () => {
  test('unauthenticated visitors are redirected to /login from every protected area', async ({ page }) => {
    for (const p of ['/supplier', '/supplier/stocks', '/retailer', '/retailer/stock']) {
      await page.goto(p)
      await page.waitForURL('**/login', { timeout: 10_000 })
    }
  })

  test('a retailer cannot open supplier pages', async ({ page }) => {
    await loginViaUi(page, RETAILER.email, RETAILER.password)
    await page.waitForURL('**/retailer/**', { timeout: 15_000 })
    await page.goto('/supplier')
    await page.waitForURL('**/retailer/stock', { timeout: 10_000 })
  })

  test('a supplier cannot open retailer pages', async ({ page }) => {
    await loginViaUi(page, SUPPLIER.email, SUPPLIER.password)
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 30_000 })
    await page.goto('/retailer/stock')
    await page.waitForURL('**/supplier', { timeout: 10_000 })
  })
})

test('AUTH-01: signed-in user without a profile lands on /login without a redirect loop', async ({ page }) => {
  const email = `noprofile-${Date.now()}@test.local`
  const { data } = await svc.auth.admin.createUser({ email, password: 'e2e-local-password', email_confirm: true })
  try {
    await loginViaUi(page, email, 'e2e-local-password')
    await page.waitForTimeout(3000)
    let navigations = 0
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations++ })
    for (const p of ['/retailer/stock', '/supplier']) {
      await page.goto(p, { waitUntil: 'load', timeout: 20_000 })
      await page.waitForTimeout(2000)
      expect(new URL(page.url()).pathname).toBe('/login')
      await expect(page.locator('input[type="email"]')).toBeVisible()
    }
    expect(navigations).toBeLessThan(12)
  } finally {
    await svc.auth.admin.deleteUser(data.user!.id)
  }
})

test('SEC-08: the Service Worker caches static assets only, never authenticated pages', async ({ page }) => {
  await loginViaUi(page, RETAILER.email, RETAILER.password)
  await page.waitForURL('**/retailer/**', { timeout: 15_000 })
  for (const p of ['/retailer/stock', '/retailer/ledger', '/retailer/sales-report']) {
    await page.goto(p)
    await page.waitForTimeout(1200)
  }
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForTimeout(2000)
  const cached: string[] = await page.evaluate(async () => {
    const out: string[] = []
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname)
    return out
  })
  const pages = cached.filter((p) => p === '/' || /^\/(retailer|supplier|login|auth)/.test(p))
  expect(pages, `authenticated pages found in Cache Storage: ${pages.join(', ')}`).toEqual([])
})

test('UX-02: Modal is an accessible dialog', async ({ page }) => {
  await loginViaUi(page, SUPPLIER.email, SUPPLIER.password)
  await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 30_000 })
  await page.goto('/supplier/retailers')
  const opener = page.getByRole('button', { name: '+ Nouveau retailer' })
  await opener.click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  await expect(dialog).toHaveAccessibleName('Nouveau retailer')
  await expect(page.getByRole('button', { name: 'Fermer' })).toBeVisible()

  // focus stays inside the dialog in both tab directions
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
  }
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
  }

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})
