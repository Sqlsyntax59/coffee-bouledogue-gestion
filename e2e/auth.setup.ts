import { test as setup, expect } from '@playwright/test'
import path from 'path'

const RETAILER_FILE = path.join(__dirname, '../.auth/retailer.json')
const SUPPLIER_FILE = path.join(__dirname, '../.auth/supplier.json')

setup('authenticate retailer', async ({ page }) => {
  await page.goto('/login')
  await page.locator('input[type="email"]').waitFor({ timeout: 15_000 })
  await page.locator('input[type="email"]').fill('contact@coffee-bouledogue.fr')
  await page.locator('input[type="password"]').fill('Bouledogue2026!')
  await page.getByRole('button', { name: 'Se connecter' }).click()

  await page.waitForURL('**/retailer/**', { timeout: 15_000 })
  await page.context().storageState({ path: RETAILER_FILE })
})

setup('authenticate supplier', async ({ page }) => {
  await page.goto('/login')
  await page.locator('input[type="email"]').waitFor({ timeout: 15_000 })
  await page.locator('input[type="email"]').fill('maleocokesix@gmail.com')
  await page.locator('input[type="password"]').fill('password123')
  await page.getByRole('button', { name: 'Se connecter' }).click()

  await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 30_000 })
  await page.context().storageState({ path: SUPPLIER_FILE })
})
