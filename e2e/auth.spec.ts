import { test, expect } from '@playwright/test'
import { RETAILER } from './credentials'

test.describe('Authentication', () => {
  test('login retailer redirects to stock page', async ({ page }) => {
    await page.goto('/login')
    await page.locator('input[type="email"]').waitFor({ timeout: 15_000 })
    await page.locator('input[type="email"]').fill(RETAILER.email)
    await page.locator('input[type="password"]').fill(RETAILER.password)
    await page.getByRole('button', { name: 'Se connecter' }).click()

    await page.waitForURL('**/retailer/**', { timeout: 15_000 })
    await expect(page.getByRole('heading', { name: 'Mon Stock Actuel' })).toBeVisible({ timeout: 10_000 })
  })

  test('login with wrong password shows error', async ({ page }) => {
    await page.goto('/login')
    await page.locator('input[type="email"]').waitFor({ timeout: 15_000 })
    await page.locator('input[type="email"]').fill(RETAILER.email)
    await page.locator('input[type="password"]').fill('wrongpassword')
    await page.getByRole('button', { name: 'Se connecter' }).click()

    await expect(page.getByText('Email ou mot de passe incorrect')).toBeVisible({ timeout: 10_000 })
  })

  test('unauthenticated access redirects to login', async ({ page }) => {
    await page.goto('/retailer/stock')
    await page.waitForURL('**/login', { timeout: 10_000 })
  })
})
