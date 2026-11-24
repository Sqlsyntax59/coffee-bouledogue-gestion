'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabaseClient'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { BarList, ColumnChart, Kpi, LoadingState, SkeletonBlock } from '@/components/ui/charts'

type RetailerStock = { id: string; name: string; totalQty: number }

export default function SupplierStocksPage() {
  const [retailers, setRetailers] = useState<RetailerStock[]>([])
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        // Load retailers with current stock summary
        const { data: retailersList, error: rErr } = await supabase
          .from('retailers')
          .select('id, name')
          .eq('is_active', true)
          .order('name')

        if (rErr) throw rErr

        // Single query for all retailers stock
        const { data: allStock } = await supabase
          .from('vw_current_stock')
          .select('retailer_id, qty_on_hand')

        const stockMap = new Map<string, number>()
        allStock?.forEach((s) => {
          stockMap.set(s.retailer_id, (stockMap.get(s.retailer_id) || 0) + (s.qty_on_hand || 0))
        })

        const enriched = (retailersList || []).map((r) => ({
          ...r,
          totalQty: stockMap.get(r.id) || 0,
        }))

        setRetailers(enriched)
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    load()
  }, [])

  const total = retailers.reduce((s, r) => s + r.totalQty, 0)
  const empty = retailers.filter((r) => r.totalQty <= 0).length
  const sorted = [...retailers].sort((a, b) => b.totalQty - a.totalQty)

  return (
    <>
      <PageHeader
        title="Stocks par Retailer"
        description="Stock total de chaque dépôt actif, calculé depuis le ledger. Ouvrez un dépôt pour le détail par produit ou l’historique de ses mouvements."
      />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-6">
        {loadingData ? (
          Array.from({ length: 3 }).map((_, i) => (
            <SkeletonBlock key={i} className={`h-[148px] rounded-panel ${i === 2 ? 'col-span-2 lg:col-span-1' : ''}`} />
          ))
        ) : (
          <>
            <Kpi label="Unités en consignation" value={total} unit="unités" icon="layers" sub="Tous dépôts actifs confondus" />
            <Kpi label="Dépôts actifs" value={retailers.length} icon="store" sub="Avec un compte actif" delay={60} />
            <div className="col-span-2 lg:col-span-1">
              <Kpi
                label="Dépôts sans stock"
                value={empty}
                icon="alert"
                tone={empty > 0 ? 'crit' : 'ok'}
                sub="Aucune unité disponible"
                delay={120}
              />
            </div>
          </>
        )}
      </div>

      {!loadingData && retailers.length > 0 && (
        <Panel className="mb-5 animate-rise delay-1" title="Stock par dépôt">
          <ColumnChart
            data={sorted.map((r) => ({ label: r.name, value: r.totalQty, detail: r.name }))}
            height={260}
            ariaLabel="Stock actuel par dépôt actif, en unités"
          />
        </Panel>
      )}

      <Panel
        accent
        className="animate-rise delay-2"
        title="Liste des retailers"
        description="Classés par stock total, du plus élevé au plus faible."
      >
        {loadingData && <LoadingState rows={5} />}
        {!loadingData && retailers.length === 0 && (
          <div className="flex flex-col items-center text-center py-10 gap-3">
            <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
              <Icon name="store" className="w-6 h-6" />
            </span>
            <p className="text-sm text-ink-2">Aucun retailer actif</p>
          </div>
        )}
        {!loadingData && retailers.length > 0 && (
          <BarList
            unit="unités"
            items={sorted.map((r) => ({
              id: r.id,
              label: r.name,
              value: r.totalQty,
              href: `/supplier/stocks/${r.id}`,
            }))}
          />
        )}
      </Panel>
    </>
  )
}
