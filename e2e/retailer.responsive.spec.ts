import { test, expect } from '@playwright/test'

/** Mobile layout (375 px): no horizontal page overflow on any retailer page (UX-04), pinch zoom allowed (UX-01). */
test.use({ viewport: { width: 375, height: 812 } })

const PAGES = ['/retailer/stock', '/retailer/sales-report', '/retailer/adjustments', '/retailer/ledger']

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

test('viewport meta does not block zooming (UX-01)', async ({ page }) => {
  await page.goto('/retailer/stock')
  const content = (await page.locator('meta[name="viewport"]').getAttribute('content')) ?? ''
  expect(content).not.toMatch(/maximum-scale\s*=\s*1(\.0)?(\D|$)/)
  expect(content).not.toMatch(/user-scalable\s*=\s*(no|0)/)
})
