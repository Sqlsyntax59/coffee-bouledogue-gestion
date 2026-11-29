import { test, expect, type Page, type Locator } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Parcours « Écran du shop » dans un navigateur, sur 5 formats (voir playwright.shop-tv.config.ts).
 * Serveurs simulés uniquement : les publications de test n'atteignent jamais la télévision du shop.
 * Les tests tactiles sont des ÉMULATIONS (Chromium, événements tactiles CDP), pas des appareils physiques.
 */
const MOCK_TV = 'http://127.0.0.1:54398'
const SENTINEL = process.env.MOCK_VPS_TOKEN || 'mock-vps-token-SENTINEL-7f3a'
const SHOTS = process.env.SHOP_TV_SCREENSHOTS_DIR

type MockState = {
  published: { theme?: string | null; sections: { id: string; column: number; width: number; visible: boolean; fontScale: number; spacing: number }[] }
  draft: { theme?: string | null; sections: { id: string; column: number; width: number; visible: boolean; fontScale: number; spacing: number }[] } | null
  calls: { method: string; route: string }[]
}
const mockState = async (page: Page): Promise<MockState> => (await page.request.get(`${MOCK_TV}/__mock/state`)).json()
const mockMode = (page: Page, mode: string) => page.request.post(`${MOCK_TV}/__mock/mode`, { data: { mode } })

async function login(page: Page) {
  await page.goto('/login')
  await page.locator('input[type="email"]').fill('e2e-supplier@test.local')
  await page.locator('input[type="password"]').fill('e2e-local-password')
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 })
}

async function openShopTv(page: Page) {
  await page.goto('/supplier/shop-tv')
  await expect(page.getByRole('heading', { name: 'Écran du shop', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('status-api')).toContainText('Joignable')
}

const frame = (page: Page) => page.frameLocator('[data-testid="tv-preview"] iframe')
const visibleBtn = (page: Page, name: RegExp) => page.getByRole('button', { name }).filter({ visible: true }).first()
const card = (page: Page, id: string) => page.locator(`[data-section-id="${id}"]`)
const lane = (page: Page, col: number) => page.getByRole('list', { name: `Colonne ${col}` })

async function startEditing(page: Page) {
  await page.getByRole('button', { name: 'Modifier la disposition' }).first().click()
  await expect(page.locator('[data-testid="tv-preview"] iframe')).toHaveAttribute('src', /draft=1/)
  await expect(page.getByTestId('tv-preview')).toHaveAttribute('data-loaded', 'true')
  await expect(card(page, 'fleurs')).toBeVisible()
}

async function selectCard(page: Page, id: string) {
  await card(page, id).getByRole('button').click()
  await expect(page.getByTestId('section-inspector')).toBeVisible()
}

async function noHorizontalOverflow(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  expect(sw, 'débordement horizontal').toBeLessThanOrEqual(cw)
}

async function dragWithMouse(page: Page, handle: Locator, target: Locator) {
  const a = (await handle.boundingBox())!
  const b = (await target.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 3 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height - 8, { steps: 12 })
  await page.mouse.up()
}

/** Glisser au doigt : vrais événements tactiles Chromium (CDP) -> Pointer Events pointerType="touch". */
async function dragWithTouch(page: Page, handle: Locator, target: Locator) {
  const a = (await handle.boundingBox())!
  const b = (await target.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const x0 = a.x + a.width / 2
  const y0 = a.y + a.height / 2
  const x1 = b.x + b.width / 2
  const y1 = b.y + b.height - 8
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] })
  for (let i = 1; i <= 14; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 14, y: y0 + ((y1 - y0) * i) / 14 }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, `${test.info().project.name}-${name}.png`), fullPage: false })
}

test.beforeEach(async ({ page }) => {
  await page.request.post(`${MOCK_TV}/__mock/reset?draft=1`)
  await login(page)
})

test('navigation vers « Écran du shop » depuis le menu fournisseur', async ({ page }) => {
  await page.goto('/supplier/export')
  const desktop = (page.viewportSize()?.width ?? 0) >= 1024
  if (!desktop) await page.getByRole('button', { name: 'Ouvrir le menu' }).click()
  const nav = page.getByRole('navigation', { name: 'Navigation principale' }).filter({ visible: true })
  await nav.getByRole('link', { name: 'Écran du shop' }).click()
  await expect(page).toHaveURL(/\/supplier\/shop-tv$/)
  await expect(page.getByRole('heading', { name: 'Écran du shop', level: 1 })).toBeVisible()
  if (desktop) await expect(nav.getByRole('link', { name: 'Écran du shop' })).toHaveAttribute('aria-current', 'page')
})

test('prévisualisation réelle : moteur TV en iframe, viewport interne 1920×1080, format 16:9', async ({ page }) => {
  const scripts: string[] = []
  page.on('response', async (r) => {
    if (r.request().resourceType() === 'script' && r.url().startsWith('http://localhost')) scripts.push(await r.text().catch(() => ''))
  })
  await openShopTv(page)
  const iframe = page.locator('[data-testid="tv-preview"] iframe')
  await expect(iframe).toHaveAttribute('src', `${MOCK_TV}/coffee-preview/`)
  await expect(frame(page).locator('#mode')).toHaveText('MODE TV')
  await expect(frame(page).locator('.s')).toHaveCount(6)
  const inner = await frame(page).locator('body').evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }))
  expect(inner).toEqual({ w: 1920, h: 1080 })
  const box = (await page.getByTestId('tv-preview').boundingBox())!
  expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02)
  await expect(page.getByTestId('status-published')).toContainText('2026')
  await expect(page.getByRole('link', { name: /Google Sheets/ })).toHaveAttribute('href', /docs\.google\.com/)
  await expect(page.getByRole('link', { name: /nouvel onglet/i })).toHaveAttribute('target', '_blank')
  await expect(page.getByRole('note')).toContainText('Phase de test')
  await noHorizontalOverflow(page)
  await shot(page, '1-apercu')
  expect(scripts.length).toBeGreaterThan(0)
  for (const js of scripts) expect(js).not.toContain(SENTINEL)
})

test('déplacement à la souris ou au doigt + aperçu instantané par postMessage', async ({ page }, info) => {
  await openShopTv(page)
  await startEditing(page)
  const touch = !!info.project.use.hasTouch
  const handle = card(page, 'infusions').locator('[data-drag-handle]')
  // Amène le plan sous l'aperçu (collant sur mobile portrait) avant de glisser
  await page.getByTestId('layout-board').evaluate((el) => {
    const sticky = document.querySelector('[data-testid="preview-sticky"]') as HTMLElement
    const offset = getComputedStyle(sticky).position === 'sticky' ? sticky.getBoundingClientRect().height + 90 : 90
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset)
  })
  if (touch) await dragWithTouch(page, handle, lane(page, 1))
  else await dragWithMouse(page, handle, lane(page, 1))
  await expect(lane(page, 1).locator('[data-section-id="infusions"]')).toBeVisible()
  await expect(page.getByTestId('status-local')).toContainText('Non enregistrées')
  // Aperçu cross-origin (localhost:3100 -> 127.0.0.1:54398) : rendu par le message, colonne 1
  const tvCard = frame(page).locator('[data-id="infusions"]')
  await expect(tvCard).toHaveAttribute('data-source', 'message')
  expect(await tvCard.evaluate((el) => (el as HTMLElement).style.gridColumn)).toMatch(/^1 \/ span 1/)
  // Accusé de réception du moteur (mission 4) affiché dans l'interface
  await expect(page.getByTestId('preview-sync')).toHaveText('Aperçu instantané confirmé par le moteur TV')
  await noHorizontalOverflow(page)
  await shot(page, '2-edition')
})

test('réglages : largeur, visibilité, taille du texte, espacement, hauteur fixe protégée', async ({ page }) => {
  await openShopTv(page)
  await startEditing(page)
  await selectCard(page, 'fleurs')
  const inspector = page.getByTestId('section-inspector')

  await inspector.getByRole('radio', { name: '2 colonnes' }).click()
  await expect(frame(page).locator('[data-id="fleurs"]')).toHaveAttribute('style', /grid-column: 1 \/ span 2/)

  const font = inspector.getByLabel('Taille du texte')
  await font.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(inspector).toContainText('110 %')
  await expect(frame(page).locator('[data-id="fleurs"]')).toHaveAttribute('style', /font-size: 1\.1em/)

  const spacing = inspector.getByLabel('Espacement sous la section')
  await spacing.focus()
  await page.keyboard.press('ArrowRight')
  await expect(inspector).toContainText('2 px')

  // Hauteur fixe : impossible sans confirmation explicite
  await inspector.getByRole('radio', { name: 'Fixe' }).click()
  const apply = inspector.getByRole('button', { name: 'Appliquer une hauteur fixe' })
  await expect(apply).toBeDisabled()
  await inspector.getByText('J’ai compris').click()
  await apply.click()
  await expect(inspector.getByLabel(/Hauteur \(60–4000 px/)).toHaveValue('600')

  // Visibilité
  await selectCard(page, 'bonbons')
  await page.getByTestId('section-inspector').getByLabel('Visible').uncheck()
  await expect(frame(page).locator('[data-id="bonbons"]')).toHaveCount(0)

  // Largeur 2 interdite en dernière colonne
  await selectCard(page, 'huiles')
  await expect(page.getByTestId('section-inspector').getByRole('radio', { name: '2 colonnes' })).toBeDisabled()
})

test('enregistrer le brouillon, annuler, abandonner', async ({ page }) => {
  await openShopTv(page)
  await startEditing(page)
  await selectCard(page, 'bonbons')
  await page.getByTestId('section-inspector').getByRole('button', { name: 'Monter' }).click()
  await expect(page.getByTestId('status-local')).toContainText('Non enregistrées')

  // Annuler (pas à pas)
  await visibleBtn(page, /^Annuler$/).click()
  await expect(page.getByTestId('status-local')).toContainText('Aucune')

  // Nouvelle modification puis enregistrement du brouillon
  await page.getByTestId('section-inspector').getByRole('button', { name: 'Monter' }).click()
  await visibleBtn(page, /^Enregistrer/).click()
  await expect(page.getByRole('status').filter({ hasText: 'Brouillon enregistré' })).toBeVisible()
  await expect(page.getByTestId('status-local')).toContainText('Aucune')
  await expect(page.getByTestId('status-draft')).toContainText('Non publié')
  const st = await mockState(page)
  expect(st.draft!.sections.find((s) => s.id === 'bonbons')!.column).toBe(2)
  expect(st.calls.some((c) => c.route === '/layout/publish')).toBe(false)

  // Abandonner les modifications locales
  await page.getByTestId('section-inspector').getByRole('button', { name: 'Droite' }).click()
  await expect(page.getByTestId('status-local')).toContainText('Non enregistrées')
  await visibleBtn(page, /^Abandonner/).click()
  await expect(page.getByTestId('status-local')).toContainText('Aucune')
})

test('publication : confirmation explicite, puis relecture', async ({ page }) => {
  await openShopTv(page)
  await startEditing(page)
  await selectCard(page, 'resines')
  await page.getByTestId('section-inspector').getByRole('radio', { name: '2 colonnes' }).click()

  await visibleBtn(page, /^Publier/).click()
  const dialog = page.getByRole('dialog', { name: 'Publier la disposition ?' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Phase de test')
  await dialog.getByRole('button', { name: 'Annuler' }).click()
  await expect(dialog).toBeHidden()
  expect((await mockState(page)).calls.some((c) => c.route === '/layout/publish')).toBe(false)

  await visibleBtn(page, /^Publier/).click()
  await dialog.getByRole('button', { name: 'Confirmer la publication' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'publiée et relue' })).toBeVisible()
  const st = await mockState(page)
  expect(st.published.sections.find((s) => s.id === 'resines')!.width).toBe(2)
  await expect(page.getByTestId('status-draft')).toContainText('Identique')
})

test('restauration : confirmation explicite requise', async ({ page }) => {
  await openShopTv(page)
  await startEditing(page)
  await page.getByRole('button', { name: 'Restaurer la disposition d’origine' }).click()
  const dialog = page.getByRole('dialog', { name: 'Restaurer la disposition d’origine ?' })
  await expect(dialog).toContainText('le brouillon et la version publiée')
  const go = dialog.getByRole('button', { name: 'Restaurer', exact: true })
  await expect(go).toBeDisabled()
  await dialog.getByRole('button', { name: 'Annuler' }).click()
  expect((await mockState(page)).calls.some((c) => c.route === '/layout/restore')).toBe(false)

  await page.getByRole('button', { name: 'Restaurer la disposition d’origine' }).click()
  await dialog.getByText('Je confirme').click()
  await go.click()
  await expect(page.getByRole('status').filter({ hasText: 'Disposition d’origine restaurée' })).toBeVisible()
  expect((await mockState(page)).calls.some((c) => c.route === '/layout/restore')).toBe(true)
})

test('erreurs réseau : message compréhensible, modifications locales conservées', async ({ page }) => {
  await openShopTv(page)
  await startEditing(page)
  await selectCard(page, 'fleurs')
  await page.getByTestId('section-inspector').getByRole('button', { name: 'Descendre' }).isDisabled()
  await page.getByTestId('section-inspector').getByRole('button', { name: 'Droite' }).click()
  await mockMode(page, 'down')
  await visibleBtn(page, /^Enregistrer/).click()
  await expect(page.getByRole('status').filter({ hasText: 'injoignable' })).toBeVisible()
  await expect(page.getByTestId('status-local')).toContainText('Non enregistrées')
  await mockMode(page, 'ok')
})

test('navigation clavier : saisir, déplacer et déposer une section', async ({ page }) => {
  await openShopTv(page)
  await startEditing(page)
  const btn = card(page, 'pre-roules').getByRole('button')
  await btn.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(lane(page, 3).locator('[data-section-id="pre-roules"]')).toBeVisible()
  // Échap annule un déplacement en cours
  await card(page, 'pre-roules').getByRole('button').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Escape')
  await expect(lane(page, 3).locator('[data-section-id="pre-roules"]')).toBeVisible()
  // Ctrl+Z annule la dernière modification
  await page.locator('body').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('Control+z')
  await expect(lane(page, 2).locator('[data-section-id="pre-roules"]')).toBeVisible()
})

test('conflit : brouillon modifié ailleurs pendant l’édition', async ({ page }) => {
  await openShopTv(page)
  await startEditing(page)
  await selectCard(page, 'fleurs')
  await page.getByTestId('section-inspector').getByRole('button', { name: 'Droite' }).click()
  const st = await mockState(page)
  await page.request.post(`${MOCK_TV}/__mock/draft`, {
    data: { version: 1, updatedAt: '2026-11-29T10:00:00Z', sections: st.draft!.sections.map((s) => ({ ...s, spacing: 6 })) },
  })
  await visibleBtn(page, /^Enregistrer/).click()
  const dialog = page.getByRole('dialog', { name: 'Brouillon modifié ailleurs' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Écraser avec mes modifications' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Brouillon enregistré' })).toBeVisible()
})

test('mise en page : aucun débordement horizontal, capture en édition', async ({ page }) => {
  await openShopTv(page)
  await noHorizontalOverflow(page)
  await startEditing(page)
  await selectCard(page, 'resines')
  await noHorizontalOverflow(page)
  await shot(page, '3-inspecteur')
})

test('thème de fond : aperçu instantané, annulation, enregistrement et publication', async ({ page }) => {
  await openShopTv(page)
  await expect(page.getByTestId('status-theme')).toContainText('Aucun')
  await startEditing(page)
  const select = page.getByLabel('Thème de l’écran')
  await select.selectOption('noel')
  await expect(frame(page).locator('body')).toHaveAttribute('data-theme', 'noel')
  await expect(page.getByTestId('status-local')).toContainText('Non enregistrées')

  // Annuler revient au thème précédent
  await visibleBtn(page, /^Annuler$/).click()
  await expect(select).toHaveValue('')
  await expect(page.getByTestId('status-local')).toContainText('Aucune')

  // Enregistrer le brouillon avec un thème
  await select.selectOption('halloween')
  await visibleBtn(page, /^Enregistrer/).click()
  await expect(page.getByRole('status').filter({ hasText: 'Brouillon enregistré' })).toBeVisible()
  let st = await mockState(page)
  expect(st.draft!.theme).toBe('halloween')
  expect(st.published.theme ?? null).toBeNull()

  // Publication : le thème est annoncé dans la confirmation
  await visibleBtn(page, /^Publier/).click()
  const dialog = page.getByRole('dialog', { name: 'Publier la disposition ?' })
  await expect(dialog).toContainText('Halloween')
  await dialog.getByRole('button', { name: 'Confirmer la publication' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'publiée et relue' })).toBeVisible()
  st = await mockState(page)
  expect(st.published.theme).toBe('halloween')
  await expect(page.getByTestId('status-theme')).toContainText('Halloween')
})
