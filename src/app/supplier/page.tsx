'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabaseClient'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { AreaChart, ColumnChart, KpiSplit, LoadingState, Ring, SkeletonBlock, fmt, type SeriesPoint } from '@/components/ui/charts'
import { fetchFinancials, formatEUR, formatEURCompact, type DepotFinancials } from '@/lib/money'

type RetailerRow = { id: string; name: string; totalStock: number; lastReport: string | null }

const MAX_WEEKS = 26
const RANGES = [8, 12, 26] as const
const dayMs = 86_400_000

function weekStart(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = (x.getUTCDay() + 6) % 7 // Monday = 0
  return new Date(x.getTime() - dow * dayMs)
}

const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })

export default function SupplierPage() {
  const [retailers, setRetailers] = useState<RetailerRow[]>([])
  const [loading, setLoading] = useState(true)
  const [missingReports, setMissingReports] = useState<Set<string>>(new Set())
  const [weekly, setWeekly] = useState<SeriesPoint[]>([])
  const [range, setRange] = useState<(typeof RANGES)[number]>(12)
  const [sales30, setSales30] = useState(0)
  const [reports30, setReports30] = useState(0)
  const [drafts, setDrafts] = useState(0)
  const [productsInStock, setProductsInStock] = useState(0)
  const [query, setQuery] = useState('')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)
  const [money, setMoney] = useState<Map<string, DepotFinancials>>(new Map())
  const [moneyError, setMoneyError] = useState(false)
  const [chartMode, setChartMode] = useState<'units' | 'value'>('value')

  useEffect(() => {
    loadDashboard()
  }, [])

  async function loadDashboard() {
    setLoading(true)
    try {
      const { data, error } = await supabase.from('retailers').select('id, name').order('name')
      if (error) {
        console.error(error)
        return
      }

      // Current stock for all retailers (from the ledger view)
      const { data: stockData } = await supabase.from('vw_current_stock').select('retailer_id, product_id, qty_on_hand')
      const stockMap = new Map<string, number>()
      const productSet = new Set<string>()
      stockData?.forEach((s) => {
        stockMap.set(s.retailer_id, (stockMap.get(s.retailer_id) || 0) + (s.qty_on_hand || 0))
        if ((s.qty_on_hand || 0) > 0) productSet.add(s.product_id)
      })
      setProductsInStock(productSet.size)

      // Latest declared period per retailer (read-only)
      const { data: lastReports } = await supabase.from('sales_reports').select('retailer_id, period_end').order('period_end', { ascending: false })
      const lastMap = new Map<string, string>()
      lastReports?.forEach((r) => {
        if (!lastMap.has(r.retailer_id)) lastMap.set(r.retailer_id, r.period_end)
      })

      setRetailers((data || []).map((r) => ({ ...r, totalStock: stockMap.get(r.id) || 0, lastReport: lastMap.get(r.id) || null })))

      // Missing monthly reports (previous month) — unchanged rule
      const now = new Date()
      const firstDayPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const firstDayCurrent = new Date(now.getFullYear(), now.getMonth(), 1)
      const { data: reports } = await supabase
        .from('sales_reports')
        .select('retailer_id')
        .gte('period_start', firstDayPrev.toISOString().split('T')[0])
        .lt('period_start', firstDayCurrent.toISOString().split('T')[0])
      const reportedIds = new Set(reports?.map((r) => r.retailer_id) || [])
      setMissingReports(new Set((data || []).map((r) => r.id).filter((id) => !reportedIds.has(id))))

      // Declared sales per week (by report end date), last 26 weeks
      const first = weekStart(new Date(Date.now() - (MAX_WEEKS - 1) * 7 * dayMs))
      const { data: sales } = await supabase
        .from('sales_reports')
        .select('period_end, sales_report_items(qty_sold)')
        .gte('period_end', first.toISOString().split('T')[0])
      const totals = new Array(MAX_WEEKS).fill(0)
      let last30 = 0
      let count30 = 0
      const since30 = Date.now() - 30 * dayMs
      sales?.forEach((r: any) => {
        const end = new Date(`${r.period_end}T00:00:00Z`)
        const qty = (r.sales_report_items || []).reduce((s: number, it: any) => s + (it.qty_sold || 0), 0)
        const idx = Math.floor((weekStart(end).getTime() - first.getTime()) / (7 * dayMs))
        if (idx >= 0 && idx < MAX_WEEKS) totals[idx] += qty
        if (end.getTime() >= since30) {
          last30 += qty
          count30 += 1
        }
      })
      setWeekly(
        totals.map((value, i) => {
          const b = new Date(first.getTime() + i * 7 * dayMs)
          return { label: shortDate.format(b), detail: `Semaine du ${shortDate.format(b)}`, value }
        })
      )
      setSales30(last30)
      setReports30(count30)

      const { count } = await supabase.from('consignments').select('id', { count: 'exact', head: true }).eq('status', 'DRAFT')
      setDrafts(count || 0)

      // Money position per depot (BIZ-03); the dashboard stays usable if it fails
      try {
        setMoney(await fetchFinancials())
        setMoneyError(false)
      } catch (e) {
        console.error(e)
        setMoneyError(true)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const totalStock = retailers.reduce((s, r) => s + r.totalStock, 0)
  const supplied = retailers.filter((r) => r.totalStock > 0).length
  const byStock = useMemo(() => [...retailers].sort((a, b) => b.totalStock - a.totalStock), [retailers])
  const reported = retailers.length - missingReports.size
  const coverage = retailers.length ? Math.round((reported / retailers.length) * 100) : 0
  const missingList = retailers.filter((r) => missingReports.has(r.id))
  const prevMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1))
  const average = retailers.length ? Math.round(totalStock / retailers.length) : 0

  // Money (HT)
  const fin = [...money.values()]
  const capital = fin.reduce((s, f) => s + f.stock_value_ht, 0)
  const due = fin.reduce((s, f) => s + f.due_ht, 0)
  const collected = fin.reduce((s, f) => s + f.collected_month_ht, 0)
  const unpricedInStock = fin.reduce((s, f) => s + (f.unpriced_in_stock || 0), 0)
  const estimatedLines = fin.reduce((s, f) => s + (f.due_estimated_lines || 0), 0)
  const unpricedLines = fin.reduce((s, f) => s + (f.due_unpriced_lines || 0), 0)
  const depotsDue = fin.filter((f) => f.due_ht > 0).length
  const depotsCollected = fin.filter((f) => f.collected_month_ht > 0).length
  const daysSince = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / dayMs) : null)
  const maxDaysWithoutRestock = fin.reduce((m, f) => Math.max(m, daysSince(f.last_restock_at) ?? 0), 0)
  const byValue = useMemo(
    () => [...retailers].sort((a, b) => (money.get(b.id)?.stock_value_ht ?? 0) - (money.get(a.id)?.stock_value_ht ?? 0)),
    [retailers, money]
  )
  const showValue = chartMode === 'value' && !moneyError
  const chartRows = showValue ? byValue : byStock
  const richest = showValue ? byValue[0] : byStock[0]

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? byStock.filter((r) => r.name.toLowerCase().includes(q)) : byStock
  }, [byStock, query])
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pageCount)
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize)

  return (
    <>
      <PageHeader
        title="Dashboard Fournisseur"
        description="L’état du réseau de dépôts en un coup d’œil : stock en consignation, ventes déclarées et déclarations attendues."
        actions={
          <Link href="/supplier/consignments" className="btn btn-primary">
            <Icon name="plus" className="w-4 h-4" />
            Nouvelle livraison
          </Link>
        }
      />

      {!loading && missingReports.size > 0 && (
        <div className="alert alert-crit mb-5" role="status">
          <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
          <p className="font-medium">
            {missingReports.size} retailer{missingReports.size > 1 ? 's' : ''} n&apos;{missingReports.size > 1 ? 'ont' : 'a'} pas soumis de déclaration le mois dernier.
          </p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-[168px] rounded-panel" />)
        ) : (
          <>
            <KpiSplit
              icon="layers"
              value={totalStock}
              label="Unités en consignation"
              tone="amber"
              stats={[
                { value: supplied, label: 'Dépôts approvisionnés' },
                { value: productsInStock, label: 'Références en stock' },
              ]}
            />
            <KpiSplit
              icon="sales"
              value={sales30}
              label="Ventes déclarées, 30 jours"
              tone="ok"
              delay={70}
              stats={[
                { value: reports30, label: 'Rapports reçus' },
                { value: drafts, label: 'Livraisons en brouillon' },
              ]}
            />
            <KpiSplit
              icon="file"
              value={coverage}
              suffix="%"
              label={`Déclarations de ${prevMonth}`}
              tone={missingReports.size > 0 ? 'crit' : 'ok'}
              delay={140}
              stats={[
                { value: reported, label: 'Dépôts à jour' },
                { value: missingReports.size, label: 'Déclarations manquantes' },
              ]}
            />
          </>
        )}
      </div>

      {/* Money position (HT): consignment model, paid at restock */}
      {!loading && !moneyError && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-3">
            <KpiSplit
              icon="layers"
              value={capital}
              format={formatEURCompact}
              label="Capital avancé (HT)"
              tone="amber"
              stats={[
                { value: depotsDue, label: 'Dépôts avec un montant dû' },
                { value: unpricedInStock, label: 'Produits en stock sans prix' },
              ]}
            />
            <KpiSplit
              icon="bolt"
              value={due}
              format={formatEURCompact}
              label="À encaisser aux réassorts"
              tone={due > 0 ? 'amber' : 'ok'}
              delay={70}
              stats={[
                { value: estimatedLines, label: 'Lignes estimées au prix actuel' },
                { value: unpricedLines, label: 'Lignes vendues sans prix' },
              ]}
            />
            <KpiSplit
              icon="check"
              value={collected}
              format={formatEURCompact}
              label="Encaissé ce mois-ci"
              tone="ok"
              delay={140}
              stats={[
                { value: depotsCollected, label: 'Dépôts réglés ce mois' },
                { value: maxDaysWithoutRestock, label: 'Jours max sans réassort' },
              ]}
            />
          </div>
          <p className="mb-5 text-xs text-ink-3">
            Montants hors taxes. Le capital avancé correspond aux paiements à venir si tout le stock est vendu ; le montant à encaisser couvre les ventes
            déclarées depuis le dernier réassort de chaque dépôt.
          </p>
        </>
      )}
      {!loading && moneyError && (
        <div className="alert alert-warn mb-5" role="status">
          <Icon name="alert" className="w-5 h-5 shrink-0" />
          <p>Les montants n’ont pas pu être chargés. Les indicateurs de stock restent à jour.</p>
        </div>
      )}

      {/* Stock per depot — lit columns + explanation card */}
      <Panel
        className="mb-5 animate-rise delay-2"
        title={showValue ? 'Capital avancé par dépôt' : 'Stock par dépôt'}
        actions={
          <>
            {!moneyError && (
              <div role="group" aria-label="Unité du graphique" className="well flex p-1 gap-1">
                {(['value', 'units'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={chartMode === m}
                    onClick={() => setChartMode(m)}
                    className={`px-3 h-8 rounded-[8px] text-[13px] font-semibold transition-colors ${
                      chartMode === m ? 'bg-amber/15 text-amber-ink ring-1 ring-inset ring-amber/50' : 'text-ink-3 hover:text-ink-2'
                    }`}
                  >
                    {m === 'value' ? '€ HT' : 'Unités'}
                  </button>
                ))}
              </div>
            )}
            <Link href="/supplier/stocks" className="btn btn-outline btn-sm">
              Tout voir <Icon name="arrowRight" className="w-4 h-4" />
            </Link>
          </>
        }
      >
        {loading ? (
          <SkeletonBlock className="h-[260px]" />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_250px] lg:items-center">
            <ColumnChart
              key={chartMode}
              data={chartRows.map((r) => ({
                label: r.name,
                value: showValue ? money.get(r.id)?.stock_value_ht ?? 0 : r.totalStock,
                detail: r.name,
              }))}
              height={270}
              format={showValue ? formatEURCompact : undefined}
              ariaLabel={showValue ? 'Capital avancé par dépôt, en euros HT' : 'Stock actuel par dépôt, en unités'}
            />
            <aside className="glass !rounded-card p-5" aria-label="Lecture du graphique">
              <span className="icon-tile">
                <Icon name="layers" className="w-5 h-5" />
              </span>
              <p className="mt-4 text-sm leading-relaxed text-ink-2">
                {showValue
                  ? 'Valeur HT de la marchandise posée chez chaque dépôt, au prix du dépôt : ce qu’il vous paiera s’il vend tout son stock.'
                  : 'Stock calculé en temps réel depuis le ledger : livraisons postées, moins les ventes déclarées, plus ou moins les ajustements.'}
              </p>
              <div className="hairline my-4" />
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-3">Moyenne par dépôt</dt>
                  <dd className="type-numeral text-ink">
                    {showValue ? formatEURCompact(retailers.length ? capital / retailers.length : 0) : fmt(average)}
                  </dd>
                </div>
                {richest && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-3">Le plus fourni</dt>
                    <dd className="truncate text-ink font-medium">{richest.name}</dd>
                  </div>
                )}
              </dl>
              {showValue && unpricedInStock > 0 && (
                <p className="mt-3 flex items-center gap-2 text-sm text-warn-ink">
                  <Icon name="alert" className="w-4 h-4 shrink-0" />
                  {unpricedInStock} produit{unpricedInStock > 1 ? 's' : ''} en stock sans prix (compté{unpricedInStock > 1 ? 's' : ''} 0 €)
                </p>
              )}
            </aside>
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mb-5">
        <Panel
          className="xl:col-span-2 animate-rise delay-3"
          title="Ventes déclarées par semaine"
          description="Quantités vendues, par semaine de fin de période déclarée."
          actions={
            <label className="relative inline-flex items-center">
              <span className="sr-only">Période affichée</span>
              <Icon name="calendar" className="pointer-events-none absolute left-3 w-4 h-4 text-ink-3" />
              <select
                value={range}
                onChange={(e) => setRange(Number(e.target.value) as (typeof RANGES)[number])}
                className="field !min-h-9 !py-1.5 !pl-9 !text-sm !w-auto"
              >
                {RANGES.map((r) => (
                  <option key={r} value={r}>
                    {r} semaines
                  </option>
                ))}
              </select>
            </label>
          }
        >
          {loading ? (
            <SkeletonBlock className="h-[240px]" />
          ) : (
            <AreaChart key={range} data={weekly.slice(-range)} height={240} ariaLabel={`Ventes déclarées par semaine sur ${range} semaines`} />
          )}
        </Panel>

        <Panel className="animate-rise delay-4" title="Déclarations du mois dernier" description={`Rapports reçus pour ${prevMonth}.`}>
          {loading ? (
            <SkeletonBlock className="h-[240px]" />
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex items-center gap-5">
                <Ring value={reported} max={retailers.length} label="Dépôts ayant déclaré" />
                <div>
                  <div className="type-numeral text-[28px] text-ink leading-none">
                    {reported}
                    <span className="text-ink-3 text-lg"> / {retailers.length}</span>
                  </div>
                  <div className="mt-1.5 text-sm text-ink-3">dépôts ont déclaré</div>
                </div>
              </div>
              {missingList.length > 0 ? (
                <ul className="flex flex-col gap-1.5 max-h-[150px] overflow-y-auto pr-1">
                  {missingList.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate text-ink-2">{r.name}</span>
                      <span className="chip chip-crit">Déclaration manquante</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-sm text-ok-ink">
                  <Icon name="check" className="w-4 h-4" /> Tous les dépôts ont déclaré.
                </p>
              )}
            </div>
          )}
        </Panel>
      </div>

      {/* Depot detail table */}
      <Panel
        accent
        className="animate-rise delay-4"
        title="Retailers - Vue d'ensemble"
        actions={
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Rechercher un dépôt</span>
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Rechercher un dépôt…"
              className="field !min-h-10 !py-2 !pl-9 !text-sm"
            />
          </label>
        }
      >
        <div>
          {loading && <LoadingState rows={5} />}
          {!loading && retailers.length === 0 && <p className="text-sm text-ink-3">Aucun retailer</p>}
          {!loading && retailers.length > 0 && (
            <div className="table-shell">
              <table className="table-pro min-w-[860px]">
                <thead>
                  <tr>
                    <th><span className="th-icon"><Icon name="store" />Dépôt</span></th>
                    <th><span className="th-icon"><Icon name="calendar" />Dernière déclaration</span></th>
                    <th><span className="th-icon"><Icon name="layers" />Stock actuel</span></th>
                    <th><span className="th-icon"><Icon name="file" />Mois dernier</span></th>
                    <th className="text-right"><span className="th-icon"><Icon name="bolt" />À encaisser</span></th>
                    <th className="text-right"><span className="th-icon"><Icon name="layers" />Capital avancé</span></th>
                    <th className="w-[1%] whitespace-nowrap"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center text-ink-3 py-8">Aucun dépôt ne correspond à « {query} ».</td>
                    </tr>
                  )}
                  {visible.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="flex items-center gap-3">
                          <span className="icon-tile !w-9 !h-9 !rounded-[10px]"><Icon name="store" className="w-4 h-4" /></span>
                          <span className="font-medium text-ink">{r.name}</span>
                        </span>
                      </td>
                      <td className="tabular">{r.lastReport ? fullDate.format(new Date(`${r.lastReport}T00:00:00Z`)) : <span className="text-ink-3">Aucune</span>}</td>
                      <td>
                        <span className={`qty-amber text-[15px] ${r.totalStock > 0 ? '' : '!text-ink-3'}`}>{fmt(r.totalStock)}</span>
                        <span className="ml-1 text-xs text-ink-3">unités</span>
                      </td>
                      <td>
                        {missingReports.has(r.id) ? <span className="chip chip-crit">Déclaration manquante</span> : <span className="chip chip-ok">Reçue</span>}
                      </td>
                      <td className="text-right tabular">
                        {money.get(r.id) ? <span className={(money.get(r.id)!.due_ht > 0) ? 'qty-amber' : 'text-ink-3'}>{formatEUR(money.get(r.id)!.due_ht)}</span> : <span className="text-ink-3">—</span>}
                      </td>
                      <td className="text-right tabular text-ink">
                        {money.get(r.id) ? formatEUR(money.get(r.id)!.stock_value_ht) : <span className="text-ink-3">—</span>}
                      </td>
                      <td>
                        <span className="flex items-center gap-1.5">
                          <Link
                            href={`/supplier/stocks/${r.id}`}
                            className="page-btn"
                            title="Stock détaillé"
                            aria-label={`Stock détaillé de ${r.name}`}
                          >
                            <Icon name="stock" className="w-4 h-4" />
                          </Link>
                          <Link
                            href={`/supplier/stocks/${r.id}/ledger`}
                            className="page-btn"
                            title="Historique ledger"
                            aria-label={`Historique ledger de ${r.name}`}
                          >
                            <Icon name="ledger" className="w-4 h-4" />
                          </Link>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="table-footer">
                <span>
                  {filtered.length === 0
                    ? 'Aucun dépôt'
                    : `Affichage de ${(current - 1) * pageSize + 1} à ${Math.min(current * pageSize, filtered.length)} sur ${filtered.length} dépôt${filtered.length > 1 ? 's' : ''}`}
                </span>
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor="dash-page-size">Lignes par page</label>
                  <select
                    id="dash-page-size"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value))
                      setPage(1)
                    }}
                    className="field !min-h-9 !py-1 !text-sm !w-[5.5rem]"
                  >
                    {[5, 10, 20].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                  <button type="button" className="page-btn" onClick={() => setPage(current - 1)} disabled={current <= 1} aria-label="Page précédente">
                    <Icon name="arrowLeft" className="w-4 h-4" />
                  </button>
                  {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                    <button key={n} type="button" className="page-btn" aria-current={n === current ? 'page' : undefined} onClick={() => setPage(n)}>
                      {n}
                    </button>
                  ))}
                  <button type="button" className="page-btn" onClick={() => setPage(current + 1)} disabled={current >= pageCount} aria-label="Page suivante">
                    <Icon name="arrowRight" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Panel>
    </>
  )
}
