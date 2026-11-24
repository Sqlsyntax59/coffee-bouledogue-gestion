import { test, expect } from '@playwright/test'
import { RETAILER_NAME } from './credentials'
import { serviceClient } from './helpers'

/** BIZ-03: money KPIs, per-depot tariffs and restock panel (supplier). Local database only. */
test.describe('Supplier - Pricing (BIZ-03)', () => {
  test('dashboard shows the money position', async ({ page }) => {
    await page.goto('/supplier')
    await expect(page.getByRole('heading', { name: 'Dashboard Fournisseur' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Capital avancé (HT)')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('À encaisser aux réassorts')).toBeVisible()
    await expect(page.getByText('Encaissé ce mois-ci')).toBeVisible()
  })

  test('products page exposes the default HT price', async ({ page }) => {
    await page.goto('/supplier/products')
    await expect(page.getByText('Prix HT par défaut').first()).toBeVisible({ timeout: 15_000 })
  })

  test('a depot price can be set from the tariffs page', async ({ page }) => {
    const svc = serviceClient()
    const { data: retailer } = await svc.from('retailers').select('id').eq('name', RETAILER_NAME).single()
    try {
      await page.goto('/supplier/retailers')
      await page.getByRole('link', { name: `Tarifs de ${RETAILER_NAME}` }).first().click()
      await expect(page.getByRole('heading', { name: `Tarifs : ${RETAILER_NAME}` })).toBeVisible({ timeout: 15_000 })

      const input = page.getByRole('textbox', { name: /Prix du dépôt pour/ }).first()
      await input.fill('3,75')
      await page.getByRole('button', { name: 'Enregistrer les tarifs' }).click()
      await expect(page.getByText('Tarifs enregistrés')).toBeVisible({ timeout: 10_000 })

      const { data: rows } = await svc.from('retailer_product_prices').select('price_ht').eq('retailer_id', retailer!.id)
      expect((rows ?? []).some((r) => Number(r.price_ht) === 3.75)).toBe(true)
    } finally {
      await svc.from('retailer_product_prices').delete().eq('retailer_id', retailer!.id)
    }
  })

  test('selecting a depot in a new delivery shows the restock panel', async ({ page }) => {
    await page.goto('/supplier/consignments')
    await expect(page.getByRole('heading', { name: 'Livraisons', exact: true })).toBeVisible({ timeout: 15_000 })
    await page.locator('select').first().selectOption({ label: RETAILER_NAME })
    await expect(page.getByRole('heading', { name: 'Réassort', exact: true })).toBeVisible({ timeout: 10_000 })
  })
})
