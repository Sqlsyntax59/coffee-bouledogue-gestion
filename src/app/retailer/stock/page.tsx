'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile } from '@/lib/auth'
import { thumbUrl } from '@/lib/thumbUrl'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { Kpi, LoadingState, SkeletonBlock, fmt } from '@/components/ui/charts'
import { formatEURCompact } from '@/lib/money'

type StockRow = { product_id: string; qty_on_hand: number; sku: string; name: string; thumbnail_path: string | null }

const LOW_STOCK = 5

export default function RetailerStockPage() {
  const [stocks, setStocks] = useState<StockRow[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [stockValue, setStockValue] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [showLowOnly, setShowLowOnly] = useState(false)
  const [sortBy, setSortBy] = useState<'name' | 'qty'>('name')

  useEffect(() => {
    async function init() {
      try {
        const profile = await fetchMyProfile()
        if (profile?.retailer_id) {
          await loadStock(profile.retailer_id)
          // Rounded total value of the goods held (never prices nor per-product values)
          const { data: value, error: valueError } = await supabase.rpc('my_stock_value')
          if (!valueError && value !== null) setStockValue(Number(value))
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    init()
  }, [])

  async function loadStock(rid: string) {
    try {
      const { data: stockData } = await supabase.from('vw_current_stock').select('product_id, qty_on_hand').eq('retailer_id', rid)

      const productIds = stockData?.map((s) => s.product_id) || []

      if (productIds.length > 0) {
        const { data: products } = await supabase.from('products').select('id, sku, name, thumbnail_path').in('id', productIds)

        const enriched = (stockData || []).map((s) => {
          const product = products?.find((p) => p.id === s.product_id)
          return {
            ...s,
            sku: product?.sku || '',
            name: product?.name || '',
            thumbnail_path: product?.thumbnail_path || null,
          }
        })
        enriched.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
        setStocks(enriched)
      }
    } catch (err) {
      console.error(err)
    }
  }

  const total = stocks.reduce((s, r) => s + (r.qty_on_hand || 0), 0)
  const inStock = stocks.filter((s) => s.qty_on_hand > 0).length
  const low = stocks.filter((s) => s.qty_on_hand > 0 && s.qty_on_hand <= LOW_STOCK).length
  const max = Math.max(1, ...stocks.map((s) => s.qty_on_hand))

  const filteredStocks = stocks
    .filter((s) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase()
        if (!s.name.toLowerCase().includes(q) && !s.sku.toLowerCase().includes(q)) return false
      }
      if (showLowOnly && !(s.qty_on_hand > 0 && s.qty_on_hand <= LOW_STOCK)) return false
      return true
    })
    .sort((a, b) =>
      sortBy === 'qty'
        ? a.qty_on_hand - b.qty_on_hand
        : a.name.localeCompare(b.name, 'fr'),
    )

  return (
    <>
      <PageHeader
        title="Mon Stock Actuel"
        description="Calculé en temps réel à partir de vos livraisons, ventes et ajustements."
        actions={
          <Link href="/retailer/sales-report" className="btn btn-primary">
            <Icon name="sales" className="w-4 h-4" />
            Nouvelle déclaration
          </Link>
        }
      />

      {!loadingData && stockValue !== null && stockValue > 0 && (
        <div className="glass animate-rise flex items-center gap-4 p-4 sm:p-5 mb-3 sm:mb-4" data-glow="">
          <span className="icon-tile">
            <Icon name="layers" className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm text-ink-2">Valeur de la marchandise en dépôt</div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
              <span className="type-numeral text-[26px] sm:text-[30px] leading-tight text-amber-ink">≈ {formatEURCompact(stockValue)}</span>
              <span className="text-sm text-ink-3">HT, valeur arrondie</span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mb-6">
        {loadingData ? (
          Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-[104px] sm:h-[148px] rounded-card sm:rounded-panel" />)
        ) : (
          <>
            <Kpi label="Unités" value={total} icon="layers" sub="Tous produits confondus" />
            <Kpi label="Références" value={inStock} icon="box" sub={`sur ${stocks.length} suivies`} delay={60} />
            <Kpi
              label="Stock bas"
              value={low}
              icon="alert"
              tone={low > 0 ? 'crit' : 'ok'}
              sub={`Produits à ${LOW_STOCK} unités ou moins`}
              delay={120}
            />
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input
          type="search"
          placeholder="Rechercher nom ou SKU…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="field flex-1 min-w-[180px]"
        />
        <button
          type="button"
          onClick={() => setShowLowOnly((v) => !v)}
          className={`btn ${showLowOnly ? 'chip chip-crit' : 'btn-secondary'}`}
        >
          Stock bas
        </button>
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-3">Trier&nbsp;:</span>
          <button
            type="button"
            onClick={() => setSortBy('name')}
            className={`btn ${sortBy === 'name' ? 'chip' : 'btn-secondary'}`}
          >
            Nom
          </button>
          <button
            type="button"
            onClick={() => setSortBy('qty')}
            className={`btn ${sortBy === 'qty' ? 'chip' : 'btn-secondary'}`}
          >
            Qté
          </button>
        </div>
        <span className="text-xs text-ink-3 ml-auto">
          {filteredStocks.length} résultat{filteredStocks.length !== 1 ? 's' : ''}
        </span>
      </div>

      <Panel className="animate-rise delay-2" title="Stock par produit (source: ledger)">
        {loadingData && <LoadingState rows={6} />}
        {!loadingData && stocks.length === 0 && (
          <div className="flex flex-col items-center text-center py-10 gap-3">
            <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
              <Icon name="box" className="w-6 h-6" />
            </span>
            <p className="text-sm text-ink-2">Aucun stock</p>
            <p className="text-sm text-ink-3 max-w-[40ch]">Votre stock apparaîtra ici dès que le fournisseur aura validé une livraison.</p>
          </div>
        )}

        {!loadingData && stocks.length > 0 && (
          <>
            {/* Mobile: cards */}
            <ul className="sm:hidden flex flex-col gap-2">
              {filteredStocks.map((s, i) => (
                <li key={s.product_id} className="well flex items-center gap-3 p-3 animate-rise" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                  <Thumb path={s.thumbnail_path} name={s.name} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink">{s.name}</div>
                    <div className="text-xs text-ink-3">{s.sku}</div>
                    <Meter value={s.qty_on_hand} max={max} />
                  </div>
                  <QtyBadge qty={s.qty_on_hand} />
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
                  </tr>
                </thead>
                <tbody>
                  {filteredStocks.map((s) => (
                    <tr key={s.product_id}>
                      <td><Thumb path={s.thumbnail_path} name={s.name} /></td>
                      <td className="text-ink-3 tabular whitespace-nowrap">{s.sku}</td>
                      <td className="text-ink font-medium">{s.name}</td>
                      <td><Meter value={s.qty_on_hand} max={max} /></td>
                      <td className="text-right"><QtyBadge qty={s.qty_on_hand} /></td>
                    </tr>
                  ))}
                </tbody>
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
