import { test, expect } from '@playwright/test'

test.describe('Retailer - Adjustments', () => {
  test('form loads with products', async ({ page }) => {
    await page.goto('/retailer/adjustments')

    await expect(page.getByRole('heading', { name: 'Ajustements' })).toBeVisible({ timeout: 10_000 })

    // Select with products
    const select = page.locator('select')
    await expect(select).toBeVisible()
    const options = select.locator('option')
    // At least default + 1 product
    expect(await options.count()).toBeGreaterThan(1)
  })

  test('submit adjustment', async ({ page }) => {
    await page.goto('/retailer/adjustments')
    await expect(page.getByRole('heading', { name: 'Ajustements' })).toBeVisible({ timeout: 10_000 })

    // Select first product (not the default "-- Sélectionner --")
    const select = page.locator('select')
    await select.selectOption({ index: 1 })

    // qty = -1
    await page.locator('input[type="number"]').fill('-1')

    // reason
    await page.locator('input[placeholder*="Casse"]').fill('E2E test casse')

    // Submit
    await page.getByRole('button', { name: "Enregistrer l'ajustement" }).click()

    await expect(page.getByText('Ajustement enregistré')).toBeVisible({ timeout: 10_000 })
  })
})
