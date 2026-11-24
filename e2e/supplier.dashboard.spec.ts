import { test, expect } from '@playwright/test'
import { RETAILER_NAME } from './credentials'

test.describe('Supplier - Dashboard', () => {
  test('dashboard loads with retailers', async ({ page }) => {
    await page.goto('/supplier')

    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 10_000 })

    // At least one retailer visible
    await expect(page.getByText(RETAILER_NAME).first()).toBeVisible({ timeout: 10_000 })
  })

  test('nav links are present', async ({ page }) => {
    await page.goto('/supplier')
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 10_000 })

    await expect(page.getByRole('link', { name: 'Retailers' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Produits' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Livraisons' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Stocks' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Export' })).toBeVisible()
  })
})
