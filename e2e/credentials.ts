/**
 * E2E accounts. Read from the environment; the defaults match the LOCAL test
 * data created by `npm run seed:e2e` (which refuses to run against a non-local
 * Supabase). Never put real account credentials in this repository.
 */
export const RETAILER = {
  email: process.env.E2E_RETAILER_EMAIL ?? 'e2e-retailer@test.local',
  password: process.env.E2E_RETAILER_PASSWORD ?? 'e2e-local-password',
}

export const SUPPLIER = {
  email: process.env.E2E_SUPPLIER_EMAIL ?? 'e2e-supplier@test.local',
  password: process.env.E2E_SUPPLIER_PASSWORD ?? 'e2e-local-password',
}

// Name of the retailer the supplier dashboard test expects to see
export const RETAILER_NAME = process.env.E2E_RETAILER_NAME ?? 'E2E Retailer'
