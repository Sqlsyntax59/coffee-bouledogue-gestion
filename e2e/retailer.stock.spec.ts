import { test, expect } from '@playwright/test'

test.describe('Retailer - Stock', () => {
  test('displays stock table with products', async ({ page }) => {
    await page.goto('/retailer/stock')

    await expect(page.getByRole('heading', { name: 'Mon Stock Actuel' })).toBeVisible({ timeout: 10_000 })

    // Table headers
    await expect(page.locator('th', { hasText: 'SKU' })).toBeVisible()
    await expect(page.locator('th', { hasText: 'Produit' })).toBeVisible()
    await expect(page.locator('th', { hasText: 'Quantité' })).toBeVisible()

    // At least 1 row (beta-r1 has stock)
    const rows = page.locator('table tbody tr')
    await expect(rows.first()).toBeVisible()
  })

  test('nav links are present', async ({ page }) => {
    await page.goto('/retailer/stock')
    await expect(page.getByRole('heading', { name: 'Mon Stock Actuel' })).toBeVisible({ timeout: 10_000 })

    await expect(page.getByRole('link', { name: 'Stock' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ventes' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ajustements' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ledger' })).toBeVisible()
  })
})
