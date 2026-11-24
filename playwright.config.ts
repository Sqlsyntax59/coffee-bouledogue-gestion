import { defineConfig, devices } from '@playwright/test'
import dotenv from 'dotenv'
import path from 'path'

// Specs read Supabase URLs/keys and CRON_SECRET from the environment
dotenv.config({ path: '.env.local', quiet: true })
delete (process.env as Record<string, string | undefined>).NODE_ENV // a NODE_ENV from an .env file must not leak into the test run or the dev server

const RETAILER_STATE = path.join(__dirname, '.auth/retailer.json')
const SUPPLIER_STATE = path.join(__dirname, '.auth/supplier.json')

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'auth',
      testMatch: /auth\.spec\.ts/,
    },
    {
      // HTTP-level checks of /api/admin/* and the cron route (no browser, no stored session)
      name: 'api',
      testMatch: /(api\.admin|cron)\.spec\.ts/,
    },
    {
      // Browser security regressions: route protection, no-profile loop, Service Worker, Modal
      name: 'security',
      testMatch: /security\.browser\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'retailer',
      testMatch: /retailer\..*\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: RETAILER_STATE,
      },
      dependencies: ['setup'],
    },
    {
      name: 'supplier',
      testMatch: /supplier\..*\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: SUPPLIER_STATE,
      },
      dependencies: ['setup'],
    },
  ],
  // PW_EXTERNAL_SERVER=1: the server is started by the caller (scripts/verify-local.mjs runs `next start`)
  webServer: process.env.PW_EXTERNAL_SERVER
    ? undefined
    : {
        command: 'npm run dev',
        url: 'http://localhost:3000',
        reuseExistingServer: true,
        timeout: 60_000,
      },
})
