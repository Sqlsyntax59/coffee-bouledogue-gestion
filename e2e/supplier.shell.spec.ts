import { test, expect } from '@playwright/test'

/** Carbon & Amber app shell (supplier): theme, command palette, active navigation, reduced motion, mobile drawer. */
test.describe('Supplier - App shell', () => {
  test('theme toggle switches to light and persists across reloads', async ({ page }) => {
    await page.goto('/supplier')
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

    await page.getByRole('button', { name: 'Passer au thème clair' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

    await page.reload()
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

    await page.getByRole('button', { name: 'Passer au thème sombre' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })

  test('command palette opens with Ctrl+K, filters and navigates', async ({ page }) => {
    await page.goto('/supplier')
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 15_000 })

    await page.keyboard.press('Control+k')
    const palette = page.getByRole('dialog', { name: 'Palette de commandes' })
    await expect(palette).toBeVisible()
    await expect(palette.getByRole('combobox')).toBeFocused()

    await page.keyboard.type('produits')
    await expect(palette.getByRole('option')).toHaveCount(1)
    await page.keyboard.press('Enter')

    await expect(page).toHaveURL(/\/supplier\/products$/)
    await expect(palette).toBeHidden()

    await page.keyboard.press('Control+k')
    await expect(palette).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(palette).toBeHidden()
  })

  test('the active navigation entry is exposed with aria-current', async ({ page }) => {
    await page.goto('/supplier/stocks')
    const nav = page.getByRole('navigation', { name: 'Navigation principale' })
    await expect(nav.getByRole('link', { name: 'Stocks' })).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current', 'page')
  })

  test('reduced motion disables entrance animations', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/supplier')
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 15_000 })
    const duration = await page.locator('.animate-page-in').first().evaluate((el) => getComputedStyle(el).animationDuration)
    expect(parseFloat(duration)).toBeLessThanOrEqual(0.01)
  })

  test.describe('mobile', () => {
    test.use({ viewport: { width: 375, height: 812 } })

    test('menu drawer opens, navigates and closes', async ({ page }) => {
      await page.goto('/supplier')
      await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 15_000 })

      await page.getByRole('button', { name: 'Ouvrir le menu' }).click()
      const drawer = page.getByRole('dialog', { name: 'Menu' })
      await expect(drawer).toBeVisible()
      await drawer.getByRole('link', { name: 'Produits' }).click()

      await expect(page).toHaveURL(/\/supplier\/products$/)
      await expect(drawer).toBeHidden()
    })
  })
})
