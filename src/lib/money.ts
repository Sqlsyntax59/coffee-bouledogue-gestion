import { supabase } from './supabaseClient'

/** Euro amounts, HT (no VAT anywhere in the app). */
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const eurCompact = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

export const formatEUR = (n: number | null | undefined) => eur.format(Number(n ?? 0))
export const formatEURCompact = (n: number | null | undefined) => eurCompact.format(Number(n ?? 0))

/** Parse a user-typed price ("12,5", "12.50 €") → number ≥ 0 with 2 decimals, or null when empty/invalid. */
export function parsePrice(input: string): number | null {
  const cleaned = input.replace(/\s|€/g, '').replace(',', '.')
  if (cleaned === '') return null
  const n = Number(cleaned)
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100) / 100
}

/** Row of the supplier_financials() RPC (supplier only). */
export type DepotFinancials = {
  retailer_id: string
  stock_value_ht: number
  unpriced_in_stock: number
  due_ht: number
  due_since: string | null
  due_estimated_lines: number
  due_unpriced_lines: number
  last_restock_at: string | null
  collected_month_ht: number
}

export async function fetchFinancials(): Promise<Map<string, DepotFinancials>> {
  const { data, error } = await supabase.rpc('supplier_financials')
  if (error) throw error
  const map = new Map<string, DepotFinancials>()
  ;(data as any[] | null)?.forEach((r) =>
    map.set(r.retailer_id, {
      ...r,
      stock_value_ht: Number(r.stock_value_ht ?? 0),
      due_ht: Number(r.due_ht ?? 0),
      collected_month_ht: Number(r.collected_month_ht ?? 0),
    })
  )
  return map
}

/**
 * Effective HT price per product for one depot (supplier only: price tables are
 * protected by RLS): depot exception, else default price, else undefined.
 */
export async function fetchEffectivePrices(retailerId: string): Promise<Map<string, number>> {
  const [{ data: defaults }, { data: exceptions }] = await Promise.all([
    supabase.from('product_prices').select('product_id, default_price_ht'),
    supabase.from('retailer_product_prices').select('product_id, price_ht').eq('retailer_id', retailerId),
  ])
  const map = new Map<string, number>()
  defaults?.forEach((d) => map.set(d.product_id, Number(d.default_price_ht)))
  exceptions?.forEach((e) => map.set(e.product_id, Number(e.price_ht)))
  return map
}
