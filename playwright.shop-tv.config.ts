import { defineConfig, devices } from '@playwright/test'

/**
 * Tests « Écran du shop » — environnement 100 % isolé : Supabase simulé, API VPS simulée et
 * moteur TV simulé (e2e/shop-tv/mock-servers.mjs). Aucune requête vers le VPS réel ni vers Supabase réel ;
 * aucune disposition de test ne peut atteindre la télévision du shop.
 *
 *   npx playwright test -c playwright.shop-tv.config.ts --trace off
 */
delete (process.env as Record<string, string | undefined>).NODE_ENV

const APP_PORT = 3100
export const MOCK_TV = 'http://127.0.0.1:54398'
const MOCK_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54399',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'mock-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key',
  COFFEE_API_BASE_URL: `${MOCK_TV}/coffee-api`,
  // Valeur factice, uniquement pour vérifier qu'elle n'atteint jamais le navigateur
  COFFEE_API_TOKEN: 'mock-vps-token-SENTINEL-7f3a',
  COFFEE_TV_PREVIEW_URL: `${MOCK_TV}/coffee-preview/`,
  COFFEE_SHEETS_URL: 'https://docs.google.com/spreadsheets/d/mock-sheet-id/edit',
  MOCK_APP_ORIGIN: `http://localhost:${APP_PORT}`,
  NEXT_TELEMETRY_DISABLED: '1',
  SHOP_TV_RATE_READ: '1000',
  SHOP_TV_RATE_WRITE: '1000',
}
Object.assign(process.env, { MOCK_VPS_TOKEN: MOCK_ENV.COFFEE_API_TOKEN })

const touch = { isMobile: true, hasTouch: true }

export default defineConfig({
  testDir: './e2e/shop-tv',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // état du mock partagé
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: 'off',
    screenshot: 'only-on-failure',
    // Navigateur préinstallé hors version épinglée (ex. conteneur cloud) : PW_CHROMIUM_EXECUTABLE=/chemin/chromium
    launchOptions: process.env.PW_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE } : {},
  },
  projects: [
    { name: 'unit', testMatch: /shoptv\.unit\.spec\.ts/ },
    { name: 'api', testMatch: /shoptv\.api\.spec\.ts/ },
    { name: 'desktop-1920', testMatch: /shoptv\.ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
    { name: 'desktop-1440', testMatch: /shoptv\.ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-390', testMatch: /shoptv\.ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], ...touch, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 } },
    { name: 'mobile-landscape', testMatch: /shoptv\.ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], ...touch, viewport: { width: 844, height: 390 }, deviceScaleFactor: 3 } },
    { name: 'tablet', testMatch: /shoptv\.ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], ...touch, viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2 } },
  ],
  webServer: [
    { command: 'node e2e/shop-tv/mock-servers.mjs', url: `${MOCK_TV}/__mock/state`, reuseExistingServer: false, env: MOCK_ENV, timeout: 20_000 },
    { command: `npx next dev -p ${APP_PORT}`, url: `http://localhost:${APP_PORT}/login`, reuseExistingServer: false, env: MOCK_ENV, timeout: 120_000 },
  ],
})
