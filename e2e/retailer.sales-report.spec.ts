import { test, expect } from '@playwright/test'

test.describe('Retailer - Sales Report', () => {
  test('form loads with products', async ({ page }) => {
    await page.goto('/retailer/sales-report')

    await expect(page.getByRole('heading', { name: 'Déclaration Ventes Hebdomadaire' })).toBeVisible({ timeout: 10_000 })

    // Date inputs pre-filled
    const dateInputs = page.locator('input[type="date"]')
    await expect(dateInputs.first()).not.toHaveValue('')
  })

  test('submit sales report with future dates', async ({ page }) => {
    await page.goto('/retailer/sales-report')
    await expect(page.getByRole('heading', { name: 'Déclaration Ventes Hebdomadaire' })).toBeVisible({ timeout: 10_000 })

    // Use unique far-future dates
    const dateInputs = page.locator('input[type="date"]')
    await dateInputs.first().fill('2099-02-01')
    await dateInputs.nth(1).fill('2099-02-07')

    // Wait for existing report check to finish
    await page.waitForTimeout(2000)

    // If an existing report is found, delete it first
    const deleteButton = page.getByRole('button', { name: 'Supprimer' })
    if (await deleteButton.isVisible({ timeout: 1000 }).catch(() => false)) {
      page.on('dialog', (dialog) => dialog.accept())
      await deleteButton.click()
      await expect(page.getByText('Rapport supprimé')).toBeVisible({ timeout: 10_000 })
      await page.waitForTimeout(2000)
    }

    // Fill first product with qty=1
    const qtyInputs = page.locator('input[type="number"]')
    const firstQty = qtyInputs.first()
    await expect(firstQty).toBeVisible()
    await expect(firstQty).toBeEnabled()
    await firstQty.fill('1')

    // Submit
    await page.getByRole('button', { name: 'Enregistrer les ventes' }).click()

    // Wait for success message
    await expect(page.getByText('Déclaration de ventes enregistrée')).toBeVisible({ timeout: 10_000 })

    // Cleanup: delete the report we just created
    await page.waitForTimeout(2000)
    const cleanupDelete = page.getByRole('button', { name: 'Supprimer' })
    if (await cleanupDelete.isVisible({ timeout: 2000 }).catch(() => false)) {
      page.on('dialog', (dialog) => dialog.accept())
      await cleanupDelete.click()
      await expect(page.getByText('Rapport supprimé')).toBeVisible({ timeout: 10_000 })
    }
  })
})
