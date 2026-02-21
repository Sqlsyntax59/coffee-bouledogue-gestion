import { test, expect } from '@playwright/test'

test.describe('Retailer - Stock', () => {
  test('displays stock table with products', async ({ page }) => {
    await page.goto('/retailer/stock')

    await expect(page.getByRole('heading', { name: 'Mon Stock Actuel' })).toBeVisible({ timeout: 10_000 })

    // Table headers
    await expect(page.locator('th', { hasText: 'SKU' })).toBeVisible()
    await expect(page.locator('th', { hasText: 'Produit' })).toBeVisible()
    await expect(page.locator('th', { hasText: 'Quantité' })).toBeVisible()

    // Table or empty state should be visible
    const hasRows = await page.locator('table tbody tr').count()
    if (hasRows > 0) {
      await expect(page.locator('table tbody tr').first()).toBeVisible()
    } else {
      await expect(page.getByText('Aucun stock')).toBeVisible()
    }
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
