'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabaseClient'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { AreaChart, BarList, Kpi, LoadingState, Ring, SkeletonBlock, fmt, type SeriesPoint } from '@/components/ui/charts'

type RetailerRow = { id: string; name: string; totalStock: number }

const WEEKS = 12
const dayMs = 86_400_000

function weekStart(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = (x.getUTCDay() + 6) % 7 // Monday = 0
  return new Date(x.getTime() - dow * dayMs)
}

const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export default function SupplierPage() {
  const [retailers, setRetailers] = useState<RetailerRow[]>([])
  const [loading, setLoading] = useState(true)
  const [missingReports, setMissingReports] = useState<Set<string>>(new Set())
  const [weekly, setWeekly] = useState<SeriesPoint[]>([])
  const [sales30, setSales30] = useState(0)
  const [drafts, setDrafts] = useState(0)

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
      const { data: stockData } = await supabase.from('vw_current_stock').select('retailer_id, qty_on_hand')
      const stockMap = new Map<string, number>()
      stockData?.forEach((s) => stockMap.set(s.retailer_id, (stockMap.get(s.retailer_id) || 0) + (s.qty_on_hand || 0)))
      setRetailers((data || []).map((r) => ({ ...r, totalStock: stockMap.get(r.id) || 0 })))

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

      // Declared sales per week (by report end date), last 12 weeks
      const first = weekStart(new Date(Date.now() - (WEEKS - 1) * 7 * dayMs))
      const { data: sales } = await supabase
        .from('sales_reports')
        .select('period_end, sales_report_items(qty_sold)')
        .gte('period_end', first.toISOString().split('T')[0])
      const buckets = Array.from({ length: WEEKS }, (_, i) => new Date(first.getTime() + i * 7 * dayMs))
      const totals = new Array(WEEKS).fill(0)
      let last30 = 0
      const since30 = Date.now() - 30 * dayMs
      sales?.forEach((r: any) => {
        const end = new Date(`${r.period_end}T00:00:00Z`)
        const qty = (r.sales_report_items || []).reduce((s: number, it: any) => s + (it.qty_sold || 0), 0)
        const idx = Math.floor((weekStart(end).getTime() - first.getTime()) / (7 * dayMs))
        if (idx >= 0 && idx < WEEKS) totals[idx] += qty
        if (end.getTime() >= since30) last30 += qty
      })
      setWeekly(
        buckets.map((b, i) => ({
          label: shortDate.format(b),
          detail: `Semaine du ${shortDate.format(b)}`,
          value: totals[i],
        }))
      )
      setSales30(last30)

      const { count } = await supabase.from('consignments').select('id', { count: 'exact', head: true }).eq('status', 'DRAFT')
      setDrafts(count || 0)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const totalStock = retailers.reduce((s, r) => s + r.totalStock, 0)
  const sorted = [...retailers].sort((a, b) => b.totalStock - a.totalStock)
  const reported = retailers.length - missingReports.size
  const missingList = retailers.filter((r) => missingReports.has(r.id))
  const prevMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1))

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
        <div className="alert alert-crit mb-6" role="status">
          <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
          <p className="font-medium">
            {missingReports.size} retailer{missingReports.size > 1 ? 's' : ''} n&apos;{missingReports.size > 1 ? 'ont' : 'a'} pas soumis de déclaration le mois dernier.
          </p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <SkeletonBlock key={i} className="h-[148px] rounded-panel" />)
        ) : (
          <>
            <Kpi label="Stock en consignation" value={totalStock} unit="unités" icon="layers" sub={`Réparti sur ${retailers.length} dépôt${retailers.length > 1 ? 's' : ''}`} />
            <Kpi label="Ventes déclarées, 30 jours" value={sales30} unit="unités" icon="sales" spark={weekly.map((w) => w.value)} sub="Tendance sur 12 semaines" delay={60} />
            <Kpi
              label="Livraisons en brouillon"
              value={drafts}
              icon="truck"
              delay={120}
              sub={drafts > 0 ? <Link href="/supplier/consignments" className="link">Poster les brouillons</Link> : 'Aucun brouillon en attente'}
            />
            <Kpi
              label="Déclarations manquantes"
              value={missingReports.size}
              icon="alert"
              tone={missingReports.size > 0 ? 'crit' : 'ok'}
              delay={180}
              sub={`Pour le mois de ${prevMonth}`}
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
        <Panel
          className="xl:col-span-2 animate-rise delay-2"
          title="Ventes déclarées par semaine"
          description="Somme des quantités vendues, par semaine de fin de période déclarée."
        >
          {loading ? <SkeletonBlock className="h-[240px]" /> : <AreaChart data={weekly} height={240} ariaLabel="Ventes déclarées par semaine sur 12 semaines" />}
        </Panel>

        <Panel className="animate-rise delay-3" title="Déclarations du mois dernier" description={`Rapports reçus pour ${prevMonth}.`}>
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

      <Panel
        className="animate-rise delay-4"
        title="Retailers - Vue d'ensemble"
        description="Stock actuel par dépôt, calculé en temps réel depuis le ledger (livraisons − ventes ± ajustements)."
      >
        {loading && <LoadingState rows={5} />}
        {!loading && retailers.length === 0 && <p className="text-sm text-ink-3">Aucun retailer</p>}
        {!loading && retailers.length > 0 && (
          <ul className="flex flex-col divide-y divide-metal/15">
            {sorted.map((r, idx) => (
              <li key={r.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <h3 className="font-semibold text-ink truncate">{r.name}</h3>
                      {missingReports.has(r.id) && <span className="chip chip-crit">Déclaration manquante</span>}
                    </div>
                    <BarRow value={r.totalStock} max={sorted[0]?.totalStock || 1} delay={idx * 40} />
                  </div>
                  <div className="flex items-center gap-1 text-sm md:justify-end">
                    <Link href={`/supplier/stocks/${r.id}`} className="btn btn-ghost btn-sm">
                      <Icon name="stock" className="w-4 h-4" /> Stock détaillé
                    </Link>
                    <Link href={`/supplier/stocks/${r.id}/ledger`} className="btn btn-ghost btn-sm">
                      <Icon name="ledger" className="w-4 h-4" /> Historique ledger
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}

function BarRow({ value, max, delay }: { value: number; max: number; delay: number }) {
  const pct = value > 0 ? Math.max(2, (value / Math.max(1, max)) * 100) : 0
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-2 flex-1 rounded-full bg-metal/15 overflow-hidden">
        <div
          className="absolute inset-y-0 left-0 rounded-full origin-left"
          style={{
            width: `${pct}%`,
            background: 'linear-gradient(90deg, rgb(var(--c-accent) / 0.55), rgb(var(--c-accent)) 70%, rgb(var(--c-accent-2)))',
            boxShadow: '0 0 12px -1px rgb(var(--c-accent) / 0.65)',
            animation: `grow-x 900ms cubic-bezier(0.16,1,0.3,1) ${delay}ms both`,
          }}
        />
      </div>
      <span className={`type-numeral text-sm w-24 text-right ${value > 0 ? 'text-ink' : 'text-ink-3'}`}>
        {fmt(value)} <span className="text-xs font-normal text-ink-3">unités</span>
      </span>
    </div>
  )
}
