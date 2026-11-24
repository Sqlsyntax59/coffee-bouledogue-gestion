'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { fetchEffectivePrices, formatEUR } from '@/lib/money'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon, { type IconName } from '@/components/ui/Icon'
import { SkeletonBlock } from '@/components/ui/charts'

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;')
}

/** HT value of a product's sales over the period (BIZ-03). */
type Valued = { qty: number; amount: number; unit: number | null; estimated: boolean; unpriced: boolean }
type Valuation = { byProduct: Map<string, Valued>; total: number; estimated: boolean; unpriced: boolean }

/** Run an `.in()` query in chunks (keeps request URLs short). */
async function inChunks<T>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await run(ids.slice(i, i + 100))
    if (error) throw error
    out.push(...(data || []))
  }
  return out
}

/**
 * Value the SALE movements of the period (same UTC month bounds as ledger_statement_lines):
 * price frozen on the sold line when it exists, else the depot's current price (estimated),
 * else 0 € (unpriced).
 */
async function valueSales(retailerId: string, period: string): Promise<Valuation> {
  const [y, m] = period.split('-').map(Number)
  const start = new Date(Date.UTC(y, m - 1, 1)).toISOString()
  const end = new Date(Date.UTC(y, m, 1) - 1000).toISOString()

  const { data: moves, error } = await supabase
    .from('stock_movements')
    .select('product_id, qty_delta, source_id')
    .eq('retailer_id', retailerId)
    .eq('movement_type', 'SALE')
    .gte('created_at', start)
    .lte('created_at', end)
  if (error) throw error

  const reportIds = [...new Set((moves || []).map((mv) => mv.source_id as string))]
  const items = await inChunks<{ id: string; report_id: string; product_id: string }>(reportIds, (chunk) =>
    supabase.from('sales_report_items').select('id, report_id, product_id').in('report_id', chunk)
  )
  const prices = await inChunks<{ sales_report_item_id: string; unit_price_ht: number }>(items.map((i) => i.id), (chunk) =>
    supabase.from('sales_item_prices').select('sales_report_item_id, unit_price_ht').in('sales_report_item_id', chunk)
  )
  const priceByItem = new Map(prices.map((p) => [p.sales_report_item_id, Number(p.unit_price_ht)]))
  const frozen = new Map<string, number>()
  items.forEach((i) => {
    const p = priceByItem.get(i.id)
    if (p !== undefined) frozen.set(`${i.report_id}|${i.product_id}`, p)
  })
  const current = await fetchEffectivePrices(retailerId)

  const byProduct = new Map<string, Valued>()
  for (const mv of moves || []) {
    const qty = Math.abs(mv.qty_delta || 0)
    const f = frozen.get(`${mv.source_id}|${mv.product_id}`)
    const c = current.get(mv.product_id)
    const price = f ?? c ?? 0
    const v = byProduct.get(mv.product_id) ?? { qty: 0, amount: 0, unit: null, estimated: false, unpriced: false }
    v.qty += qty
    v.amount += qty * price
    if (f === undefined && c !== undefined) v.estimated = true
    if (f === undefined && c === undefined) v.unpriced = true
    byProduct.set(mv.product_id, v)
  }
  let total = 0
  byProduct.forEach((v) => {
    v.amount = Math.round(v.amount * 100) / 100
    v.unit = v.qty > 0 && !(v.unpriced && v.amount === 0) ? Math.round((v.amount / v.qty) * 100) / 100 : null
    total += v.amount
  })
  const all = [...byProduct.values()]
  return {
    byProduct,
    total: Math.round(total * 100) / 100,
    estimated: all.some((v) => v.estimated),
    unpriced: all.some((v) => v.unpriced),
  }
}

/** Two-option segmented control with a sliding amber plate. */
function Segmented<T extends string>({
  label,
  labelId,
  value,
  onChange,
  options,
}: {
  label: string
  labelId: string
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; icon: IconName }[]
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div>
      <span id={labelId} className="field-label">{label}</span>
      <div role="group" aria-labelledby={labelId} className="well relative grid grid-cols-2 p-1">
        <span
          aria-hidden="true"
          className="absolute top-1 bottom-1 left-1 rounded-[8px] transition-transform duration-500 ease-out-expo"
          style={{
            width: 'calc(50% - 0.25rem)',
            transform: `translateX(${index * 100}%)`,
            background: 'linear-gradient(180deg, rgb(var(--c-accent) / 0.22), rgb(var(--c-accent) / 0.1))',
            boxShadow: 'inset 0 0 0 1px rgb(var(--c-accent) / 0.45), 0 0 18px -6px rgb(var(--c-accent) / 0.7)',
          }}
        />
        {options.map((o) => {
          const active = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onChange(o.value)}
              aria-pressed={active}
              className={`relative z-[1] flex items-center justify-center gap-2 min-h-[2.5rem] px-3 rounded-[8px] text-sm font-medium transition-colors ${
                active ? 'text-ink' : 'text-ink-3 hover:text-ink-2'
              }`}
            >
              <Icon name={o.icon} className={`w-4 h-4 ${active ? 'text-amber-ink' : ''}`} />
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function ExportPage() {
  const [retailers, setRetailers] = useState<any[]>([])
  const [retailerId, setRetailerId] = useState('')
  const [period, setPeriod] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [mode, setMode] = useState<'detail' | 'summary'>('detail')
  const [format, setFormat] = useState<'csv' | 'pdf'>('pdf')
  const [lastValuation, setLastValuation] = useState<{ retailerId: string; period: string; total: number; estimated: boolean; unpriced: boolean } | null>(null)

  useEffect(() => {
    async function load() {
      try {
        const { data: r } = await supabase.from('retailers').select('*').order('name')
        setRetailers(r || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    load()

    const now = new Date()
    const yyyy = now.getFullYear()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    setPeriod(`${yyyy}-${mm}`)
  }, [])

  const movementLabels: Record<string, string> = {
    CONSIGNMENT_POSTED: 'Livraison',
    SALE: 'Vente',
    ADJUSTMENT: 'Ajustement',
    CONSIGNMENT_CANCELLED: 'Annulation livraison',
  }

  async function fetchData() {
    const retailerName = retailers.find((r) => r.id === retailerId)?.name || retailerId
    const periodStart = `${period}-01T00:00:00`
    const periodEnd = new Date(new Date(periodStart).getFullYear(), new Date(periodStart).getMonth() + 1, 0, 23, 59, 59).toISOString()

    if (mode === 'detail') {
      const { data, error } = await supabase
        .from('stock_movements')
        .select('created_at, qty_delta, movement_type, note, products(sku, name)')
        .eq('retailer_id', retailerId)
        .gte('created_at', periodStart)
        .lte('created_at', periodEnd)
        .order('created_at', { ascending: true })
      if (error) throw error
      return { data, retailerName, type: 'detail' as const }
    } else {
      const { data, error } = await supabase.rpc('ledger_statement_lines', {
        p_retailer_id: retailerId,
        p_period: period,
      })
      if (error) throw error
      const valuation = await valueSales(retailerId, period)
      return { data, retailerName, type: 'summary' as const, valuation }
    }
  }

  function formatPeriodLabel(p: string) {
    const [y, m] = p.split('-')
    const months = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
    return `${months[parseInt(m, 10) - 1]} ${y}`
  }

  function generatePdfHtml(result: any) {
    const { data, retailerName, type } = result
    const now = new Date()
    const generatedAt = `${now.toLocaleDateString('fr-FR')} à ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
    const periodLabel = formatPeriodLabel(period)
    const title = type === 'detail' ? 'Relevé de mouvements' : 'Synthèse des stocks'

    let tableHead = ''
    let tableBody = ''
    let summaryHtml = ''

    if (type === 'detail') {
      tableHead = '<tr><th>Date</th><th>Heure</th><th>SKU</th><th>Produit</th><th>Type</th><th class="r">Qté</th><th>Note</th></tr>'
      let totalDelivered = 0, totalSold = 0, totalAdj = 0
      tableBody = data.map((m: any) => {
        const d = new Date(m.created_at)
        const date = d.toLocaleDateString('fr-FR')
        const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        const p = m.products as any
        const label = movementLabels[m.movement_type] || m.movement_type
        const qty = m.qty_delta
        const qtyClass = qty > 0 ? 'pos' : qty < 0 ? 'neg' : ''
        const qtyStr = qty > 0 ? `+${qty}` : `${qty}`
        if (m.movement_type === 'CONSIGNMENT_POSTED') totalDelivered += qty
        else if (m.movement_type === 'SALE') totalSold += Math.abs(qty)
        else if (m.movement_type === 'ADJUSTMENT') totalAdj += qty
        return `<tr><td>${date}</td><td>${heure}</td><td class="mono">${escapeHtml(p?.sku || '')}</td><td>${escapeHtml(p?.name || '')}</td><td><span class="badge ${escapeHtml(m.movement_type.toLowerCase())}">${escapeHtml(label)}</span></td><td class="r ${qtyClass}">${qtyStr}</td><td class="note">${escapeHtml(m.note || '')}</td></tr>`
      }).join('')
      summaryHtml = `<div class="summary"><span>Total mouvements : <b>${data.length}</b></span><span class="pos">Livraisons : <b>+${totalDelivered}</b></span><span class="neg">Ventes : <b>-${totalSold}</b></span><span>Ajustements : <b>${totalAdj >= 0 ? '+' : ''}${totalAdj}</b></span></div>`
    } else {
      const valuation: Valuation = result.valuation
      tableHead = '<tr><th>SKU</th><th>Produit</th><th class="r">Livraisons</th><th class="r">Ventes</th><th class="r">Ajustements</th><th class="r">Delta net</th><th class="r">Stock fin</th><th class="r">Prix HT</th><th class="r">Montant ventes HT</th></tr>'
      tableBody = data.map((row: any) => {
        const delta = row.net_delta_in_period
        const deltaClass = delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''
        const v = valuation.byProduct.get(row.product_id)
        const unit = v?.unit != null ? `${formatEUR(v.unit)}${v.estimated ? ' *' : ''}` : v?.unpriced ? 'sans prix' : '—'
        const amount = v ? formatEUR(v.amount) : formatEUR(0)
        return `<tr><td class="mono">${escapeHtml(row.sku)}</td><td>${escapeHtml(row.name)}</td><td class="r pos">${row.delivered_in_period}</td><td class="r neg">${row.sold_in_period}</td><td class="r">${row.adjustments_in_period}</td><td class="r ${deltaClass}">${delta >= 0 ? '+' : ''}${delta}</td><td class="r"><b>${row.stock_end_period}</b></td><td class="r">${escapeHtml(unit)}</td><td class="r"><b>${escapeHtml(amount)}</b></td></tr>`
      }).join('')
      const notes = [
        valuation.estimated ? '* prix actuel du dépôt (vente déclarée avant la mise en place des tarifs)' : '',
        valuation.unpriced ? 'Produits sans prix comptés 0 €' : '',
      ].filter(Boolean)
      summaryHtml = `<div class="summary"><span>Total des ventes HT : <b>${escapeHtml(formatEUR(valuation.total))}</b></span>${notes.map((n) => `<span class="note">${escapeHtml(n)}</span>`).join('')}</div>`
    }

    return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)} - ${escapeHtml(retailerName)} - ${escapeHtml(periodLabel)}</title>
<style>
  @page { size: landscape; margin: 15mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, 'Segoe UI', sans-serif; font-size: 11px; color: #1a1a2e; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 3px solid #FF8A00; }
  .header-left { display: flex; align-items: center; gap: 14px; }
  .header-logo { width: 56px; height: 56px; border-radius: 50%; border: 2px solid #FF8A00; }
  .header h1 { font-size: 18px; color: #0D141C; margin-bottom: 2px; }
  .header .brand-sub { font-size: 9px; color: #B35A00; letter-spacing: 3px; text-transform: uppercase; font-weight: 700; margin-bottom: 2px; }
  .header h2 { font-size: 14px; font-weight: 400; color: #444; }
  .header .meta { text-align: right; font-size: 10px; color: #888; }
  .header .meta b { color: #333; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th { background: #18212B; color: white; padding: 8px 10px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
  td { padding: 6px 10px; border-bottom: 1px solid #e5e7eb; }
  tr:nth-child(even) { background: #f6f7f8; }
  .r { text-align: right; }
  .mono { font-family: 'Courier New', monospace; font-size: 10px; }
  .pos { color: #16a34a; }
  .neg { color: #dc2626; }
  .note { font-size: 10px; color: #666; max-width: 200px; }
  .badge { padding: 2px 8px; border-radius: 10px; font-size: 9px; font-weight: 600; }
  .badge.consignment_posted { background: #dcfce7; color: #166534; }
  .badge.sale { background: #fee2e2; color: #991b1b; }
  .badge.adjustment { background: #fef3c7; color: #92400e; }
  .badge.consignment_cancelled { background: #eceef1; color: #3b4652; }
  .summary { display: flex; flex-wrap: wrap; gap: 24px; padding: 10px 14px; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 6px; font-size: 11px; }
  .footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 9px; color: #aaa; text-align: center; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <img src="/icon-192.png" alt="Logo" class="header-logo" />
      <div>
        <h1><span style="color:#FF8A00">COFFEE</span> BOULEDOGUE</h1>
        <div class="brand-sub">&#9679; CBD &#9679;</div>
        <h2>${escapeHtml(title)} — ${escapeHtml(retailerName)}</h2>
      </div>
    </div>
    <div class="meta">
      <div>Période : <b>${escapeHtml(periodLabel)}</b></div>
      <div>Généré le : <b>${escapeHtml(generatedAt)}</b></div>
    </div>
  </div>
  <table>
    <thead>${tableHead}</thead>
    <tbody>${tableBody}</tbody>
  </table>
  ${summaryHtml}
  <div class="footer">Coffee BouleDogue CBD — Depot Supervision — Document généré automatiquement</div>
</body>
</html>`
  }

  function downloadCsv(result: any) {
    const { data, retailerName, type } = result
    let csv = ''
    let filename = ''

    if (type === 'detail') {
      const headers = ['date', 'heure', 'retailer', 'sku', 'produit', 'type', 'quantite', 'note']
      const rows = data.map((m: any) => {
        const d = new Date(m.created_at)
        const date = d.toLocaleDateString('fr-FR')
        const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        const p = m.products as any
        return [date, heure, retailerName, p?.sku || '', p?.name || '', movementLabels[m.movement_type] || m.movement_type, m.qty_delta, m.note || '']
          .map((v) => `"${v}"`).join(',')
      })
      csv = [headers.join(','), ...rows].join('\n')
      filename = `mouvements_${retailerName.replace(/\s+/g, '_')}_${period}.csv`
    } else {
      const valuation: Valuation = result.valuation
      const headers = ['sku', 'produit', 'livraisons', 'ventes', 'ajustements', 'delta_net', 'stock_fin', 'prix_unitaire_ht', 'montant_ventes_ht']
      const rows = data.map((row: any) => {
        const v = valuation.byProduct.get(row.product_id)
        return [
          row.sku, row.name, row.delivered_in_period, row.sold_in_period, row.adjustments_in_period, row.net_delta_in_period, row.stock_end_period,
          v?.unit != null ? v.unit.toFixed(2) : '',
          (v?.amount ?? 0).toFixed(2),
        ]
          .map((val) => `"${val ?? ''}"`)
          .join(',')
      })
      const totalRow = ['TOTAL', '', '', '', '', '', '', '', valuation.total.toFixed(2)].map((val) => `"${val}"`).join(',')
      csv = [headers.join(','), ...rows, totalRow].join('\n')
      filename = `synthese_${retailerName.replace(/\s+/g, '_')}_${period}.csv`
    }

    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  async function handleExport() {
    setMessage('')
    setLoading(true)
    if (!retailerId || !period) {
      setMessage('Veuillez sélectionner un retailer et une période')
      setLoading(false)
      return
    }

    try {
      const result = await fetchData()
      if (!result.data || result.data.length === 0) {
        setMessage('Aucune donnée disponible')
        setLoading(false)
        return
      }

      if (format === 'pdf') {
        const html = generatePdfHtml(result)
        const printWindow = window.open('', '_blank')
        if (!printWindow) {
          setMessage('Popup bloquée — autorisez les popups pour ce site')
          setLoading(false)
          return
        }
        printWindow.document.write(html)
        printWindow.document.close()
        printWindow.onload = () => {
          printWindow.print()
        }
      } else {
        downloadCsv(result)
      }

      if (result.type === 'summary') {
        setLastValuation({ retailerId, period, total: result.valuation.total, estimated: result.valuation.estimated, unpriced: result.valuation.unpriced })
      }

      setMessage('Export réussi')
      setTimeout(() => setMessage(''), 3000)
    } catch (err: any) {
      console.error(err)
      setMessage(`Erreur: ${err.message || 'Export échoué'}`)
    } finally {
      setLoading(false)
    }
  }

  const header = (
    <PageHeader
      title="Export"
      description="Générez le relevé d’un dépôt pour un mois donné : chaque mouvement pour la traçabilité, ou les totaux par produit pour la facturation."
    />
  )

  if (loadingData) {
    return (
      <>
        {header}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
          <SkeletonBlock className="h-[420px] rounded-panel" />
          <SkeletonBlock className="h-[320px] rounded-panel" />
        </div>
      </>
    )
  }

  // Message tone (display only): success, neutral "no data", everything else is a problem to fix.
  const tone = message === 'Export réussi' ? 'ok' : message === 'Aucune donnée disponible' ? 'info' : 'crit'
  const periodValid = /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
  const retailerName = retailers.find((r) => r.id === retailerId)?.name

  return (
    <>
      {header}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <Panel className="animate-rise delay-1" title="Paramètres de l’export">
          <div className="flex flex-col gap-5">
            <div>
              <Segmented
                label="Type d'export"
                labelId="export-mode-label"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'detail', label: 'Détail (traçabilité)', icon: 'ledger' },
                  { value: 'summary', label: 'Synthèse (résumé)', icon: 'layers' },
                ]}
              />
              <p className="text-xs text-ink-3 mt-2">
                {mode === 'detail'
                  ? 'Chaque mouvement avec date, heure, type et quantité'
                  : 'Totaux par produit : livraisons, ventes, ajustements, stock fin, montant des ventes HT'}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="export-retailer" className="field-label">Retailer</label>
                <select
                  id="export-retailer"
                  value={retailerId}
                  onChange={(e) => setRetailerId(e.target.value)}
                  className="field"
                >
                  <option value="">-- Sélectionner --</option>
                  {retailers.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="export-period" className="field-label">Période (YYYY-MM)</label>
                <input
                  id="export-period"
                  type="text"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  pattern="\d{4}-\d{2}"
                  inputMode="numeric"
                  className="field tabular"
                />
              </div>
            </div>

            <Segmented
              label="Format"
              labelId="export-format-label"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'pdf', label: 'PDF', icon: 'file' },
                { value: 'csv', label: 'CSV', icon: 'download' },
              ]}
            />
          </div>
        </Panel>

        <Panel className="animate-rise delay-2 lg:sticky lg:top-8" title="Récapitulatif" glow>
          <dl className="flex flex-col gap-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <dt className="text-ink-3">Document</dt>
              <dd className="text-right font-medium text-ink">
                {mode === 'detail' ? 'Relevé de mouvements' : 'Synthèse des stocks'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-ink-3">Dépôt</dt>
              <dd className={`text-right font-medium ${retailerName ? 'text-ink' : 'text-ink-3'}`}>
                {retailerName ?? 'À choisir'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-ink-3">Période</dt>
              <dd className={`text-right font-medium capitalize ${periodValid ? 'text-ink' : 'text-crit-ink'}`}>
                {periodValid ? formatPeriodLabel(period) : 'Format attendu : AAAA-MM'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-ink-3">Format</dt>
              <dd className="text-right font-medium text-ink">{format === 'pdf' ? 'PDF (impression)' : 'CSV (tableur)'}</dd>
            </div>
            {mode === 'summary' && lastValuation && lastValuation.retailerId === retailerId && lastValuation.period === period && (
              <div className="flex items-start justify-between gap-3">
                <dt className="text-ink-3">Ventes HT du mois</dt>
                <dd className="text-right">
                  <span className="qty-amber type-numeral text-[17px]">{formatEUR(lastValuation.total)}</span>
                  {lastValuation.estimated && <span className="block text-xs text-ink-3">dont lignes estimées au prix actuel</span>}
                  {lastValuation.unpriced && <span className="block text-xs text-crit-ink">produits sans prix comptés 0 €</span>}
                </dd>
              </div>
            )}
          </dl>

          <div className="hairline my-5" />

          {message && (
            <div
              role={tone === 'crit' ? 'alert' : 'status'}
              className={`alert ${tone === 'ok' ? 'alert-ok' : tone === 'info' ? 'alert-info' : 'alert-crit'} mb-4`}
            >
              <Icon name={tone === 'ok' ? 'check' : tone === 'info' ? 'info' : 'alert'} className="w-5 h-5 shrink-0 mt-px" />
              <p className="font-medium">{message}</p>
            </div>
          )}

          <button
            type="button"
            onClick={handleExport}
            disabled={loading}
            className="btn btn-primary w-full min-h-[2.875rem]"
          >
            {loading ? (
              <>
                <span className="inline-block w-4 h-4 rounded-full border-2 border-amber-on/30 border-t-amber-on animate-spin" aria-hidden="true" />
                Export...
              </>
            ) : (
              <>
                <Icon name={format === 'pdf' ? 'file' : 'download'} className="w-4 h-4" />
                {format === 'pdf' ? 'Générer PDF' : 'Télécharger CSV'}
              </>
            )}
          </button>
          {format === 'pdf' && (
            <p className="mt-3 text-xs text-ink-3 text-center">Le document s’ouvre dans un nouvel onglet, prêt à imprimer.</p>
          )}
        </Panel>
      </div>
    </>
  )
}
