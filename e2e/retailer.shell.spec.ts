import { test, expect } from '@playwright/test'

/** Carbon & Amber app shell (retailer, mobile first): bottom tab bar and contextual help. */
test.describe('Retailer - App shell', () => {
  test('contextual help is available from the desktop rail', async ({ page }) => {
    await page.goto('/retailer/stock')
    await expect(page.getByRole('heading', { name: 'Mon Stock Actuel' })).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: 'Aide sur cette page' }).click()
    await expect(page.getByRole('note')).toContainText('Votre stock en temps réel')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('note')).toBeHidden()
  })

  test.describe('mobile', () => {
    test.use({ viewport: { width: 375, height: 812 } })

    test('bottom tab bar shows the four sections and navigates', async ({ page }) => {
      await page.goto('/retailer/stock')
      await expect(page.getByRole('heading', { name: 'Mon Stock Actuel' })).toBeVisible({ timeout: 15_000 })

      const tabs = page.getByRole('navigation', { name: 'Navigation principale' })
      await expect(tabs.getByRole('link')).toHaveCount(4)
      await expect(tabs.getByRole('link', { name: 'Stock' })).toHaveAttribute('aria-current', 'page')

      await tabs.getByRole('link', { name: 'Ventes' }).click()
      await expect(page).toHaveURL(/\/retailer\/sales-report$/)
      await expect(page.getByRole('heading', { name: 'Déclaration Ventes Mensuelle' })).toBeVisible({ timeout: 15_000 })
      await expect(tabs.getByRole('link', { name: 'Ventes' })).toHaveAttribute('aria-current', 'page')
    })

    test('help opens from the mobile header', async ({ page }) => {
      await page.goto('/retailer/adjustments')
      await expect(page.getByRole('heading', { name: 'Ajustements (Casse/Perte)' })).toBeVisible({ timeout: 15_000 })

      await page.getByRole('button', { name: 'Aide', exact: true }).click()
      await expect(page.getByRole('note')).toContainText('Corrigez le stock')
    })
  })
})
