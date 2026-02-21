import { test, expect } from '@playwright/test'

test.describe('Supplier - Dashboard', () => {
  test('dashboard loads with retailers', async ({ page }) => {
    await page.goto('/supplier')

    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 10_000 })

    // At least one retailer visible (beta retailers exist)
    await expect(page.getByText('Beta Retailer 1')).toBeVisible({ timeout: 10_000 })
  })

  test('nav links are present', async ({ page }) => {
    await page.goto('/supplier')
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 10_000 })

    await expect(page.getByRole('link', { name: 'Retailers' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Produits' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Livraisons' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Stocks' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Export CSV' })).toBeVisible()
  })
})
