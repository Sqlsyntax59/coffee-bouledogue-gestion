'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile } from '@/lib/auth'
import { thumbUrl } from '@/lib/thumbUrl'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { Kpi, LoadingState, fmt } from '@/components/ui/charts'

const movementLabels: Record<string, string> = {
  'CONSIGNMENT_POSTED': 'Livraison',
  'CONSIGNMENT_CANCELLED': 'Annulation livraison',
  'SALE': 'Vente',
  'ADJUSTMENT': 'Ajustement',
}

const movementChips: Record<string, string> = {
  'CONSIGNMENT_POSTED': 'chip-ok',
  'CONSIGNMENT_CANCELLED': 'chip-crit',
  'SALE': 'chip-amber',
  'ADJUSTMENT': 'chip-muted',
}

export default function RetailerLedgerPage() {
  const [retailerId, setRetailerId] = useState<string | null>(null)
  const [movements, setMovements] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(0)
  const PAGE_SIZE = 50

  useEffect(() => {
    // Default: last 30 days
    const now = new Date()
    const monthAgo = new Date()
    monthAgo.setDate(monthAgo.getDate() - 30)
    setDateFrom(monthAgo.toISOString().split('T')[0])
    setDateTo(now.toISOString().split('T')[0])
  }, [])

  useEffect(() => {
    async function init() {
      try {
        const profile = await fetchMyProfile()
        if (profile?.retailer_id) {
          setRetailerId(profile.retailer_id)
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    init()
  }, [])

  useEffect(() => {
    if (!retailerId || !dateFrom || !dateTo) return
    setPage(0)
  }, [retailerId, dateFrom, dateTo])

  useEffect(() => {
    if (!retailerId || !dateFrom || !dateTo) return
    loadLedger()
  }, [retailerId, dateFrom, dateTo, page])

  async function loadLedger() {
    if (!retailerId) return
    setLoadingData(true)
    try {
      const { data: mvts, error } = await supabase
        .from('stock_movements')
        .select('id, product_id, qty_delta, movement_type, note, created_at')
        .eq('retailer_id', retailerId)
        .gte('created_at', dateFrom)
        .lte('created_at', dateTo + 'T23:59:59')
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)

      if (error) throw error

      // Enrich with product names
      const productIds = [...new Set(mvts?.map((m) => m.product_id))]
      const { data: products } = await supabase
        .from('products')
        .select('id, sku, name, thumbnail_path')
        .in('id', productIds)

      const enriched = mvts?.map((m) => {
        const product = products?.find((p) => p.id === m.product_id)
        return {
          ...m,
          sku: product?.sku || '',
          productName: product?.name || '',
          thumbnail_path: product?.thumbnail_path || null,
        }
      })

      setMovements(enriched || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingData(false)
    }
  }

  // Totals of the movements currently displayed (this page of results)
  const entries = movements.reduce((s, m) => s + (m.qty_delta > 0 ? m.qty_delta : 0), 0)
  const exits = movements.reduce((s, m) => s + (m.qty_delta < 0 ? -m.qty_delta : 0), 0)
  const balance = entries - exits

  return (
    <>
      <PageHeader
        title="Mon Ledger"
        description="L’historique de tous vos mouvements : livraisons, ventes, corrections. Filtrez par période."
      />

      <Panel className="mb-6 animate-rise delay-1" bodyClassName="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <div className="min-w-0">
          <label htmlFor="ledger-from" className="field-label">De</label>
          <input
            id="ledger-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="field min-w-0 sm:w-44"
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="ledger-to" className="field-label">À</label>
          <input
            id="ledger-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="field min-w-0 sm:w-44"
          />
        </div>
        <button onClick={loadLedger} className="btn btn-primary col-span-full min-h-[2.75rem]">
          <Icon name="filter" className="w-4 h-4" />
          Filtrer
        </button>
      </Panel>

      {!loadingData && movements.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-6">
          <Kpi label="Entrées" value={entries} unit="unités" icon="arrowRight" tone="ok" sub="Mouvements affichés" />
          <Kpi label="Sorties" value={exits} unit="unités" icon="arrowLeft" tone="crit" sub="Mouvements affichés" delay={60} />
          <div className="col-span-2 lg:col-span-1">
            <Kpi label="Solde" value={balance} unit="unités" icon="layers" sub="Entrées − sorties" delay={120} />
          </div>
        </div>
      )}

      <Panel
        className="animate-rise delay-2"
        title={`Mouvements (${movements.length})`}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="btn btn-secondary btn-sm"
            >
              <Icon name="arrowLeft" className="w-4 h-4" />
              Précédent
            </button>
            <span className="text-sm text-ink-3 tabular px-1">Page {page + 1}</span>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={movements.length < PAGE_SIZE}
              className="btn btn-secondary btn-sm"
            >
              Suivant
              <Icon name="arrowRight" className="w-4 h-4" />
            </button>
          </div>
        }
      >
        {loadingData && <LoadingState rows={6} />}
        {!loadingData && movements.length === 0 && (
          <p className="py-6 text-center text-sm text-ink-3">Aucun mouvement</p>
        )}
        {!loadingData && movements.length > 0 && (
          <>
            {/* Mobile: cards */}
            <ul className="sm:hidden flex flex-col gap-2">
              {movements.map((m) => (
                <li key={m.id} className="well flex items-start gap-3 p-3">
                  <Thumb path={m.thumbnail_path} name={m.productName} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink">{m.productName}</div>
                    <div className="mt-0.5 text-xs text-ink-3 tabular">
                      {m.sku} · {new Date(m.created_at).toLocaleString('fr-FR')}
                    </div>
                    <div className="mt-2">
                      <span className={`chip ${movementChips[m.movement_type] || 'chip-muted'}`}>
                        {movementLabels[m.movement_type] || m.movement_type}
                      </span>
                    </div>
                    {m.note && <p className="mt-1.5 text-xs text-ink-3 break-words">{m.note}</p>}
                  </div>
                  <Delta qty={m.qty_delta} />
                </li>
              ))}
            </ul>

            {/* Tablet & desktop: table */}
            <div className="hidden sm:block table-shell">
              <table className="table-pro">
                <thead>
                  <tr>
                    <th className="w-12"><span className="sr-only">Image</span></th>
                    <th>Date</th>
                    <th>SKU</th>
                    <th>Produit</th>
                    <th>Type</th>
                    <th className="text-right">Delta</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td><Thumb path={m.thumbnail_path} name={m.productName} /></td>
                      <td className="whitespace-nowrap tabular">{new Date(m.created_at).toLocaleString('fr-FR')}</td>
                      <td className="text-ink-3 tabular">{m.sku}</td>
                      <td className="text-ink font-medium">{m.productName}</td>
                      <td>
                        <span className={`chip ${movementChips[m.movement_type] || 'chip-muted'}`}>
                          {movementLabels[m.movement_type] || m.movement_type}
                        </span>
                      </td>
                      <td className="text-right"><Delta qty={m.qty_delta} /></td>
                      <td className="text-xs text-ink-3">{m.note || '-'}</td>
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
    <div className="w-9 h-9 shrink-0 rounded-ctrl overflow-hidden bg-metal/15 ring-1 ring-metal/25">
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

function Delta({ qty }: { qty: number }) {
  return (
    <span className={`type-numeral text-base whitespace-nowrap ${qty >= 0 ? 'text-ok-ink' : 'text-crit-ink'}`}>
      {qty >= 0 ? '+' : ''}{fmt(qty)}
    </span>
  )
}
