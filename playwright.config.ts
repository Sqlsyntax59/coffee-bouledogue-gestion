import { defineConfig, devices } from '@playwright/test'
import path from 'path'

const RETAILER_STATE = path.join(__dirname, '.auth/retailer.json')
const SUPPLIER_STATE = path.join(__dirname, '.auth/supplier.json')

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['html', { open: 'never' }]],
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
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
