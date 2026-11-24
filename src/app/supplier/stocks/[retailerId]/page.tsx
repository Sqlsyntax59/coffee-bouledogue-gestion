'use client'

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabaseClient'
import { thumbUrl } from '@/lib/thumbUrl'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { Kpi, LoadingState, SkeletonBlock, fmt } from '@/components/ui/charts'
import { fetchEffectivePrices, formatEUR, formatEURCompact } from '@/lib/money'

type StockRow = { product_id: string; qty_on_hand: number; sku: string; name: string; thumbnail_path: string | null }

const LOW_STOCK = 5

export default function RetailerStockDetailPage() {
  const params = useParams()
  const retailerId = params.retailerId as string

  const [retailer, setRetailer] = useState<any>(null)
  const [stocks, setStocks] = useState<StockRow[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [prices, setPrices] = useState<Map<string, number>>(new Map())

  useEffect(() => {
    async function load() {
      try {
        // Load retailer info
        const { data: ret, error: rErr } = await supabase
          .from('retailers')
          .select('id, name')
          .eq('id', retailerId)
          .single()

        if (rErr) throw rErr
        setRetailer(ret)

        // Effective HT prices for this depot (supplier-only tables)
        try {
          setPrices(await fetchEffectivePrices(retailerId))
        } catch (e) {
          console.error(e)
        }

        // Load current stock per product
        const { data: stockData, error: sErr } = await supabase
          .from('vw_current_stock')
          .select('product_id, qty_on_hand')
          .eq('retailer_id', retailerId)

        if (sErr) throw sErr

        // Enrich with product details
        const productIds = stockData?.map((s) => s.product_id) || []

        if (productIds.length > 0) {
          const { data: products } = await supabase
            .from('products')
            .select('id, sku, name, thumbnail_path')
            .in('id', productIds)

          const enriched = stockData?.map((s) => {
            const product = products?.find((p) => p.id === s.product_id)
            return {
              ...s,
              sku: product?.sku || '',
              name: product?.name || '',
              thumbnail_path: product?.thumbnail_path || null,
            }
          })

          setStocks(enriched || [])
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    load()
  }, [retailerId])

  const total = stocks.reduce((s, r) => s + (r.qty_on_hand || 0), 0)
  const inStock = stocks.filter((s) => s.qty_on_hand > 0).length
  const low = stocks.filter((s) => s.qty_on_hand > 0 && s.qty_on_hand <= LOW_STOCK).length
  const max = Math.max(1, ...stocks.map((s) => s.qty_on_hand))
  const valueOf = (s: StockRow) => (s.qty_on_hand > 0 ? s.qty_on_hand * (prices.get(s.product_id) ?? 0) : 0)
  const stockValue = stocks.reduce((sum, s) => sum + valueOf(s), 0)
  const unpriced = stocks.filter((s) => s.qty_on_hand > 0 && !prices.has(s.product_id)).length

  return (
    <>
      <PageHeader
        title={`Stock: ${retailer?.name ?? ''}`}
        description="Stock actuel par produit pour ce dépôt, calculé depuis le ledger."
        back={
          <Link href="/supplier/stocks" className="btn btn-ghost btn-sm -ml-3">
            <Icon name="arrowLeft" className="w-4 h-4" />
            Retour
          </Link>
        }
        actions={
          <>
            <Link href={`/supplier/retailers/${retailerId}/prices`} className="btn btn-outline">
              <Icon name="file" className="w-4 h-4" />
              Tarifs du dépôt
            </Link>
            <Link href={`/supplier/stocks/${retailerId}/ledger`} className="btn btn-secondary">
              <Icon name="ledger" className="w-4 h-4" />
              Voir ledger
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        {loadingData ? (
          Array.from({ length: 4 }).map((_, i) => <SkeletonBlock key={i} className="h-[148px] rounded-panel" />)
        ) : (
          <>
            <div className="col-span-2 lg:col-span-1 glass p-4 sm:p-5 animate-rise flex flex-col min-h-[104px] sm:min-h-[148px]" data-glow="">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[13px] sm:text-sm text-ink-2">Valeur du stock (HT)</span>
                <span className="icon-tile !hidden sm:!inline-flex !w-9 !h-9"><Icon name="layers" className="w-[18px] h-[18px]" /></span>
              </div>
              <div className="mt-2 sm:mt-3 type-numeral text-[26px] sm:text-[30px] leading-none text-amber-ink">{formatEURCompact(stockValue)}</div>
              <div className="mt-auto pt-2 text-xs text-ink-3">
                {unpriced > 0 ? `${unpriced} produit${unpriced > 1 ? 's' : ''} sans prix (compté${unpriced > 1 ? 's' : ''} 0 €)` : 'Au prix appliqué à ce dépôt'}
              </div>
            </div>
            <Kpi label="Unités en stock" value={total} icon="layers" sub="Tous produits confondus" />
            <Kpi label="Références" value={inStock} icon="box" sub={`sur ${stocks.length} suivies`} delay={60} />
            <div className="col-span-2 lg:col-span-1">
              <Kpi
                label="Stock bas"
                value={low}
                icon="alert"
                tone={low > 0 ? 'crit' : 'ok'}
                sub={`Produits à ${LOW_STOCK} unités ou moins`}
                delay={120}
              />
            </div>
          </>
        )}
      </div>

      <Panel className="animate-rise delay-2" title="Stock actuel par produit">
        {loadingData && <LoadingState rows={6} />}
        {!loadingData && stocks.length === 0 && (
          <div className="flex flex-col items-center text-center py-10 gap-3">
            <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
              <Icon name="box" className="w-6 h-6" />
            </span>
            <p className="text-sm text-ink-2">Aucun stock</p>
          </div>
        )}

        {!loadingData && stocks.length > 0 && (
          <>
            {/* Mobile: cards */}
            <ul className="sm:hidden flex flex-col gap-2">
              {stocks.map((s) => (
                <li key={s.product_id} className="well flex items-center gap-3 p-3">
                  <Thumb path={s.thumbnail_path} name={s.name} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink">{s.name}</div>
                    <div className="text-xs text-ink-3">{s.sku}</div>
                    <Meter value={s.qty_on_hand} max={max} />
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <QtyBadge qty={s.qty_on_hand} />
                    <span className="text-xs tabular text-ink-3">{prices.has(s.product_id) ? formatEUR(valueOf(s)) : 'Sans prix'}</span>
                  </div>
                </li>
              ))}
            </ul>

            {/* Tablet & desktop: table */}
            <div className="hidden sm:block table-shell">
              <table className="table-pro">
                <thead>
                  <tr>
                    <th className="w-14"><span className="sr-only">Image</span></th>
                    <th>SKU</th>
                    <th>Produit</th>
                    <th className="w-[34%]">Niveau</th>
                    <th className="text-right">Quantité</th>
                    <th className="text-right">Prix HT</th>
                    <th className="text-right">Valeur HT</th>
                  </tr>
                </thead>
                <tbody>
                  {stocks.map((s) => (
                    <tr key={s.product_id}>
                      <td><Thumb path={s.thumbnail_path} name={s.name} /></td>
                      <td className="text-ink-3 tabular whitespace-nowrap">{s.sku}</td>
                      <td className="text-ink font-medium">{s.name}</td>
                      <td><Meter value={s.qty_on_hand} max={max} /></td>
                      <td className="text-right"><QtyBadge qty={s.qty_on_hand} /></td>
                      <td className="text-right tabular">
                        {prices.has(s.product_id) ? formatEUR(prices.get(s.product_id)) : <span className="chip chip-crit">Sans prix</span>}
                      </td>
                      <td className="text-right tabular text-ink">{formatEUR(valueOf(s))}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={6}>Total</td>
                    <td className="text-right tabular qty-amber">{formatEUR(stockValue)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </Panel>
    </>
  )
}

function Thumb({ path, name }: { path: string | null; name: string }) {
  return (
    <div className="w-10 h-10 shrink-0 rounded-ctrl overflow-hidden bg-metal/15 ring-1 ring-metal/25">
      {path ? (
        <img src={thumbUrl(path)!} alt={name} className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-ink-3">
          <Icon name="image" className="w-4 h-4" />
        </div>
      )}
    </div>
  )
}

function Meter({ value, max }: { value: number; max: number }) {
  const pct = value > 0 ? Math.max(3, (value / max) * 100) : 0
  const low = value > 0 && value <= LOW_STOCK
  return (
    <div className="relative mt-1.5 h-1.5 rounded-full bg-metal/15 overflow-hidden" aria-hidden="true">
      <div
        className="absolute inset-y-0 left-0 rounded-full origin-left"
        style={{
          width: `${pct}%`,
          background: low
            ? 'rgb(var(--c-crit))'
            : 'linear-gradient(90deg, rgb(var(--c-accent) / 0.55), rgb(var(--c-accent)) 70%, rgb(var(--c-accent-2)))',
          boxShadow: low ? '0 0 10px -1px rgb(var(--c-crit) / 0.7)' : '0 0 10px -1px rgb(var(--c-accent) / 0.6)',
          animation: 'grow-x 800ms cubic-bezier(0.16,1,0.3,1) both',
        }}
      />
    </div>
  )
}

function QtyBadge({ qty }: { qty: number }) {
  const low = qty > 0 && qty <= LOW_STOCK
  return (
    <span className="inline-flex flex-col items-end">
      <span className={`type-numeral text-lg leading-none ${qty <= 0 ? 'text-ink-3' : 'qty-amber'}`}>{fmt(qty)}</span>
      {low && <span className="mt-1 text-[11px] font-medium text-crit-ink">Stock bas</span>}
    </span>
  )
}
