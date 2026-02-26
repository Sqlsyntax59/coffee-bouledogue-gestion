import { test, expect } from '@playwright/test'

test.describe('Retailer - Adjustments', () => {
  test('form loads with products', async ({ page }) => {
    await page.goto('/retailer/adjustments')

    await expect(page.getByRole('heading', { name: 'Ajustements (Casse/Perte)' })).toBeVisible({ timeout: 10_000 })

    // Custom dropdown button (not a native select)
    const dropdown = page.locator('button', { hasText: 'Sélectionner' })
    await expect(dropdown).toBeVisible()
  })

  test('submit adjustment', async ({ page }) => {
    await page.goto('/retailer/adjustments')
    await expect(page.getByRole('heading', { name: 'Ajustements (Casse/Perte)' })).toBeVisible({ timeout: 10_000 })

    // Open custom dropdown and select first product
    const dropdown = page.locator('button', { hasText: 'Sélectionner' })
    await dropdown.click()
    const firstOption = page.locator('.absolute.z-10 button').first()
    await expect(firstOption).toBeVisible({ timeout: 5_000 })
    await firstOption.click()

    // qty = -1
    await page.locator('input[type="number"]').fill('-1')

    // reason
    await page.locator('input[placeholder*="Casse"]').fill('E2E test casse')

    // Submit
    await page.getByRole('button', { name: "Enregistrer l'ajustement" }).click()

    await expect(page.getByText('Ajustement enregistré')).toBeVisible({ timeout: 10_000 })
  })
})
