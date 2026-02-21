import { test, expect } from '@playwright/test'

test.describe('Supplier - Consignments', () => {
  test.describe.serial('DRAFT → POST → CANCEL cycle', () => {
    test('create a DRAFT consignment', async ({ page }) => {
      await page.goto('/supplier/consignments')
      await expect(page.getByRole('heading', { name: 'Livraisons', exact: true })).toBeVisible({ timeout: 10_000 })

      // Select first retailer
      const retailerSelect = page.locator('select').first()
      await retailerSelect.selectOption({ index: 1 })

      // Set delivery date
      await page.locator('input[type="date"]').fill('2099-06-15')

      // Add a product
      await page.getByText('+ Ajouter un produit').click()

      // Select first product in item row
      const productSelect = page.locator('.flex.gap-2 select').first()
      await productSelect.selectOption({ index: 1 })

      // Set quantity
      await page.locator('input[placeholder="Qté"]').fill('5')

      // Submit
      await page.getByRole('button', { name: 'Créer la livraison (DRAFT)' }).click()

      await expect(page.getByText('Livraison créée')).toBeVisible({ timeout: 10_000 })

      // Verify DRAFT badge visible in recent list
      await expect(page.locator('text=DRAFT').first()).toBeVisible()
    })

    test('post the DRAFT consignment', async ({ page }) => {
      await page.goto('/supplier/consignments')
      await expect(page.getByRole('heading', { name: 'Livraisons', exact: true })).toBeVisible({ timeout: 10_000 })

      // Find and click Post button on first DRAFT
      const postButton = page.getByRole('button', { name: /Poster.*valider le stock/ }).first()
      await expect(postButton).toBeVisible({ timeout: 5_000 })
      await postButton.click()

      await expect(page.getByText('Consignation postée')).toBeVisible({ timeout: 10_000 })
    })

    test('cancel the POSTED consignment', async ({ page }) => {
      await page.goto('/supplier/consignments')
      await expect(page.getByRole('heading', { name: 'Livraisons', exact: true })).toBeVisible({ timeout: 10_000 })

      // Handle the prompt dialog for cancel reason
      page.on('dialog', async (dialog) => {
        await dialog.accept('E2E test annulation')
      })

      const cancelButton = page.getByRole('button', { name: /Annuler.*reversal/ }).first()
      await expect(cancelButton).toBeVisible({ timeout: 5_000 })
      await cancelButton.click()

      await expect(page.getByText('Consignation annulée')).toBeVisible({ timeout: 10_000 })
    })
  })
})
