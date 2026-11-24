import { test, expect } from '@playwright/test'
import { RETAILER_NAME } from './credentials'
import { serviceClient } from './helpers'

/**
 * BIZ-03, retailer side: the depot sees the rounded value of its goods,
 * never a unit price. Local database only (prices set and removed here).
 */
test.describe('Retailer - Stock value (BIZ-03)', () => {
  const svc = serviceClient()
  const created: string[] = []

  test.beforeAll(async () => {
    const { data: retailer } = await svc.from('retailers').select('id').eq('name', RETAILER_NAME).single()
    const { data: stock } = await svc.from('vw_current_stock').select('product_id, qty_on_hand').eq('retailer_id', retailer!.id)
    const inStock = (stock ?? []).filter((s) => s.qty_on_hand > 0).map((s) => s.product_id)
    const { data: existing } = await svc.from('product_prices').select('product_id').in('product_id', inStock)
    const missing = inStock.filter((id) => !(existing ?? []).some((e) => e.product_id === id))
    if (missing.length) {
      await svc.from('product_prices').insert(missing.map((product_id) => ({ product_id, default_price_ht: 2.37 })))
      created.push(...missing)
    }
  })

  test.afterAll(async () => {
    if (created.length) await svc.from('product_prices').delete().in('product_id', created)
  })

  test('shows the rounded value of the goods and no unit price', async ({ page }) => {
    await page.goto('/retailer/stock')
    await expect(page.getByRole('heading', { name: 'Mon Stock Actuel' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Valeur de la marchandise en dépôt')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(/≈\s?[\d\s ]+\s?€/)).toBeVisible()

    // The unit price used for the test never reaches the retailer's page
    const html = await page.content()
    expect(html).not.toContain('2,37')
    // (Price tables being unreadable by retailers is covered at database level: scripts/pricing-tests.ts, T10.)
  })
})
