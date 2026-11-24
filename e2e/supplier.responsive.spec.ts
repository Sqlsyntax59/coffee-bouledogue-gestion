import { test, expect } from '@playwright/test'

/** Mobile layout (375 px): no horizontal page overflow on any supplier page (UX-04). */
test.use({ viewport: { width: 375, height: 812 } })

const PAGES = ['/supplier', '/supplier/stocks', '/supplier/consignments', '/supplier/products', '/supplier/retailers', '/supplier/export']

for (const path of PAGES) {
  test(`no horizontal overflow at 375px: ${path}`, async ({ page }) => {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(800)
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  })
}
