'use client'

import { useState, useEffect, FormEvent } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile } from '@/lib/auth'
import { thumbUrl } from '@/lib/thumbUrl'
import { enqueue } from '@/lib/offlineQueue'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import OfflineBanner from '@/components/OfflineBanner'
import Modal from '@/components/Modal'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon, { type IconName } from '@/components/ui/Icon'
import { SkeletonBlock, fmt } from '@/components/ui/charts'

export default function SalesReportContent() {
  const [retailerId, setRetailerId] = useState<string | null>(null)
  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')
  const [note, setNote] = useState('')
  const [stocks, setStocks] = useState<any[]>([])
  const [sales, setSales] = useState<Record<string, number>>({})
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [existingReport, setExistingReport] = useState<any>(null)
  const [checkingReport, setCheckingReport] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)

  const { isOnline, pendingCount, syncing, refreshCount } = useOfflineSync(() => {
    if (retailerId) { loadStock(retailerId); checkExistingReport(true) }
  })

  useEffect(() => {
    async function init() {
      try {
        const profile = await fetchMyProfile()
        if (profile?.retailer_id) {
          setRetailerId(profile.retailer_id)
          await loadStock(profile.retailer_id)
        }

        // Default: previous full month
        const now = new Date()
        const firstDayPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        const lastDayPrev = new Date(now.getFullYear(), now.getMonth(), 0)
        setPeriodStart(firstDayPrev.toISOString().split('T')[0])
        setPeriodEnd(lastDayPrev.toISOString().split('T')[0])
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    init()
  }, [])

  // Check if report exists when dates change
  useEffect(() => {
    if (retailerId && periodStart && periodEnd) {
      checkExistingReport()
    }
  }, [retailerId, periodStart, periodEnd])

  // keepMessage: after a submit/delete, do not overwrite the success message
  async function checkExistingReport(keepMessage = false) {
    if (!retailerId || !periodStart || !periodEnd) return

    setCheckingReport(true)
    try {
      const { data: report } = await supabase
        .from('sales_reports')
        .select(`
          id,
          note,
          created_at,
          sales_report_items(product_id, qty_sold)
        `)
        .eq('retailer_id', retailerId)
        .eq('period_start', periodStart)
        .eq('period_end', periodEnd)
        .maybeSingle()

      if (report) {
        setExistingReport(report)
        // Pre-fill sales from existing report
        const salesMap: Record<string, number> = {}
        report.sales_report_items?.forEach((item: any) => {
          salesMap[item.product_id] = item.qty_sold
        })
        setSales(salesMap)
        setNote(report.note || '')
        if (!keepMessage) {
          setMessage(`ℹ️ Rapport existant trouvé (${new Date(report.created_at).toLocaleString('fr-FR')}) - Modifiez les dates pour créer un nouveau rapport`)
        }
      } else {
        setExistingReport(null)
        setSales({})
        setNote('')
        if (!keepMessage) setMessage('')
      }
    } catch (err: any) {
      // No report found (404) is normal
      if (err?.code !== 'PGRST116') {
        console.error('Error checking report:', err)
      }
      setExistingReport(null)
      setSales({})
      setNote('')
      setMessage('')
    } finally {
      setCheckingReport(false)
    }
  }

  async function loadStock(rid: string) {
    try {
      const { data: stockData } = await supabase
        .from('vw_current_stock')
        .select('product_id, qty_on_hand')
        .eq('retailer_id', rid)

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
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    setLoading(true)

    if (!retailerId || !periodStart || !periodEnd) {
      setMessage('Veuillez remplir tous les champs')
      setLoading(false)
      return
    }

    try {
      // Build items array
      const items = Object.entries(sales)
        .filter(([_, qty]) => qty > 0)
        .map(([productId, qty]) => ({
          product_id: productId,
          qty_sold: qty,
        }))

      if (items.length === 0) {
        setMessage('Veuillez saisir au moins une vente')
        setLoading(false)
        return
      }

      // Si offline : enqueue localement et on s'arrête là
      if (!navigator.onLine) {
        await enqueue({
          type: 'sales_report',
          payload: {
            p_retailer_id: retailerId,
            p_period_start: periodStart,
            p_period_end: periodEnd,
            p_note: note || null,
            p_items: items,
          },
        })
        setMessage('ℹ️ Pas de connexion — déclaration sauvegardée localement')
        setLoading(false)
        await refreshCount()
        return
      }

      // Call RPC
      const { data, error } = await supabase.rpc('create_sales_report', {
        p_retailer_id: retailerId,
        p_period_start: periodStart,
        p_period_end: periodEnd,
        p_note: note || null,
        p_items: items, // Pass as array, not stringified
      })

      if (error) throw error

      setMessage('✓ Déclaration de ventes enregistrée avec succès')
      // Only clear our own message: a later message (e.g. deletion) must survive
      setTimeout(() => setMessage((m) => (m.startsWith('✓ Déclaration') ? '' : m)), 3000)
      setSales({})
      setNote('')
      // Reload stock and check for new report
      await loadStock(retailerId)
      await checkExistingReport(true)
    } catch (err: any) {
      console.error('Sales report error:', err)

      // Extract error message from Supabase PostgrestError
      let errorMsg = 'Erreur inconnue'
      if (err?.message) {
        errorMsg = err.message
      } else if (err?.details) {
        errorMsg = err.details
      } else if (err?.hint) {
        errorMsg = err.hint
      } else {
        errorMsg = JSON.stringify(err)
      }

      // Check for duplicate key error
      if (errorMsg.includes('duplicate key') || errorMsg.includes('sales_reports_retailer_id')) {
        setMessage('⚠️ Un rapport existe déjà pour cette période. Modifiez les dates pour créer un nouveau rapport.')
      } else if (errorMsg.toLowerCase().includes('insufficient stock') || errorMsg.includes('Stock insuffisant')) {
        setMessage(`Erreur: Stock insuffisant - vérifiez votre stock actuel`)
      } else {
        setMessage(`Erreur: ${errorMsg}`)
      }
    } finally {
      setLoading(false)
    }
  }

  function handleDeleteExisting() {
    if (!existingReport) return
    setShowDeleteModal(true)
  }

  async function confirmDelete() {
    setLoading(true)
    setMessage('')

    try {
      // Atomic deletion via RPC (stock_movements + items + report in one transaction)
      const { error } = await supabase.rpc('delete_my_sales_report', {
        p_report_id: existingReport.id,
      })

      if (error) throw error

      // Reset state immediately
      setExistingReport(null)
      setSales({})
      setNote('')

      setMessage('✓ Rapport supprimé avec succès - vous pouvez maintenant saisir les nouvelles ventes')

      await loadStock(retailerId!)

      // Re-check to ensure report is really gone (keep the success message)
      await checkExistingReport(true)
    } catch (err: any) {
      console.error('Delete error:', err)
      setMessage(`Erreur lors de la suppression: ${err.message || 'Erreur inconnue'}`)
    } finally {
      setLoading(false)
    }
  }

  const header = (
    <PageHeader
      title="Déclaration Ventes Mensuelle"
      description="Indiquez les quantités vendues sur la période. Une seule déclaration par période ; elle ne peut pas dépasser votre stock."
    />
  )

  if (loadingData) {
    return (
      <>
        {header}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <SkeletonBlock className="h-[420px] rounded-panel" />
          <SkeletonBlock className="h-[260px] rounded-panel" />
        </div>
        <span className="sr-only" role="status">Chargement…</span>
      </>
    )
  }

  const readOnly = !!existingReport
  const declaredUnits = Object.values(sales).reduce((s, q) => s + (q > 0 ? q : 0), 0)
  const declaredProducts = Object.values(sales).filter((q) => q > 0).length
  const tone = messageTone(message)

  return (
    <>
      {header}
      <OfflineBanner isOnline={isOnline} pendingCount={pendingCount} syncing={syncing} />

      {existingReport && (
        <div className="alert alert-warn mb-6" role="status">
          <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold">Rapport existant pour cette période</p>
            <p className="mt-1 opacity-90">Créé le {new Date(existingReport.created_at).toLocaleString('fr-FR')}</p>
            <p className="mt-1 opacity-90">Les valeurs ci-dessous sont affichées en lecture seule.</p>
          </div>
          <button type="button" onClick={handleDeleteExisting} disabled={loading} className="btn btn-danger btn-sm shrink-0">
            <Icon name="trash" className="w-4 h-4" />
            Supprimer
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:[grid-template-areas:'products_period'_'products_submit'] lg:grid-rows-[auto_1fr]"
      >
        {/* Period & note */}
        <Panel className="animate-rise delay-1 lg:[grid-area:period]" title="Période" description="Par défaut : le mois précédent complet.">
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3 [&_input]:min-w-0">
            <div>
              <label htmlFor="period-start" className="field-label">Période début</label>
              <input
                id="period-start"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                required
                className="field tabular"
              />
            </div>
            <div>
              <label htmlFor="period-end" className="field-label">Période fin</label>
              <input
                id="period-end"
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                required
                className="field tabular"
              />
            </div>
          </div>

          {checkingReport && (
            <p className="mt-3 flex items-center gap-2 text-xs text-ink-3" role="status">
              <span className="inline-block w-3 h-3 rounded-full border-2 border-amber/30 border-t-amber animate-spin" aria-hidden="true" />
              Vérification rapport existant...
            </p>
          )}

          <div className="mt-4">
            <label htmlFor="sales-note" className="field-label">Note (optionnel)</label>
            <input
              id="sales-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Semaine calme"
              className="field"
              disabled={readOnly}
            />
          </div>
        </Panel>

        {/* Products */}
        <Panel
          className="animate-rise delay-2 lg:[grid-area:products]"
          title="Produits vendus"
          description={readOnly ? 'Valeurs du rapport existant (lecture seule)' : 'Saisissez rapidement les quantités vendues'}
        >
          {stocks.length === 0 && (
            <div className="flex flex-col items-center text-center py-10 gap-3">
              <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
                <Icon name="box" className="w-6 h-6" />
              </span>
              <p className="text-sm text-ink-2">Aucun produit en stock</p>
              <p className="text-sm text-ink-3 max-w-[40ch]">Les produits apparaîtront ici dès qu’une livraison aura été validée par le fournisseur.</p>
            </div>
          )}

          {stocks.length > 0 && (
            <ul className="flex flex-col gap-2">
              {stocks.map((s, i) => {
                const qty = sales[s.product_id] ?? 0
                const over = !readOnly && qty > s.qty_on_hand
                const inputId = `qty-${s.product_id}`
                return (
                  <li
                    key={s.product_id}
                    className={`well flex items-center gap-3 p-2.5 sm:p-3 transition-shadow animate-rise ${
                      qty > 0 && !over ? 'ring-1 ring-amber/35' : ''
                    } ${over ? 'ring-1 ring-crit/50' : ''}`}
                    style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
                  >
                    <Thumb path={s.thumbnail_path} name={s.name} />
                    <div className="min-w-0 flex-1">
                      <label htmlFor={inputId} className="block truncate text-sm font-medium text-ink">
                        {s.name}
                      </label>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="text-ink-3 tabular">{s.sku}</span>
                        <span className="text-ink-2">
                          Stock <span className="type-numeral text-ink">{fmt(s.qty_on_hand)}</span>
                        </span>
                        {!readOnly && qty > 0 && !over && (
                          <span className="text-amber-ink">Reste {fmt(s.qty_on_hand - qty)}</span>
                        )}
                        {over && <span className="font-medium text-crit-ink">Dépasse le stock</span>}
                      </div>
                    </div>
                    <input
                      id={inputId}
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max={existingReport ? undefined : s.qty_on_hand}
                      placeholder="Qté vendue"
                      value={sales[s.product_id] ?? ''}
                      onChange={(e) =>
                        setSales({ ...sales, [s.product_id]: parseInt(e.target.value) || 0 })
                      }
                      className="field w-[92px] sm:w-28 shrink-0 text-right type-numeral placeholder:text-xs placeholder:font-normal"
                      disabled={readOnly}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>

        {/* Summary + submit: sticky above the tab bar on mobile, sticky in the side column on desktop */}
        <div className="sticky bottom-[5.75rem] z-20 self-end lg:[grid-area:submit] lg:self-start lg:top-8 lg:bottom-auto">
          <div className="glass backdrop-blur-xl p-4 sm:p-5 flex flex-col gap-3">
            {message && (
              <div className={`alert ${ALERT_CLASS[tone]}`} role={tone === 'crit' ? 'alert' : 'status'}>
                <Icon name={ALERT_ICON[tone]} className="w-5 h-5 shrink-0 mt-px" />
                <p className="min-w-0">{message.replace(/^(✓|ℹ️|⚠️)\s*/u, '')}</p>
              </div>
            )}

            <div className="hidden lg:flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink-2">Total déclaré</span>
              <span className="text-sm text-ink-3">
                <span className="type-numeral text-[22px] text-ink">{fmt(declaredUnits)}</span> unités
              </span>
            </div>
            <div className="hidden lg:block text-xs text-ink-3 -mt-2">
              {declaredProducts} produit{declaredProducts > 1 ? 's' : ''} sur {stocks.length}
            </div>

            <div className="flex items-center gap-3">
              <div className="lg:hidden min-w-0">
                <div className="type-numeral text-lg text-ink leading-none">{fmt(declaredUnits)}</div>
                <div className="text-[11px] text-ink-3 mt-1 whitespace-nowrap">unités déclarées</div>
              </div>
              <button type="submit" disabled={loading} className="btn btn-primary flex-1 h-12 text-[15px]">
                {loading ? (
                  <>
                    <span className="inline-block w-4 h-4 rounded-full border-2 border-amber-on/30 border-t-amber-on animate-spin" aria-hidden="true" />
                    Enregistrement...
                  </>
                ) : (
                  <>
                    <Icon name="check" className="w-4 h-4" />
                    Enregistrer les ventes
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Supprimer le rapport de ventes"
      >
        <p className="text-sm text-ink">Voulez-vous vraiment supprimer ce rapport de ventes ?</p>
        <p className="text-sm text-ink-2 mt-2">
          <strong>ATTENTION :</strong> Cela annulera les mouvements de stock correspondants et le stock sera recalculé.
        </p>
        <div className="flex gap-3 justify-end mt-6">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowDeleteModal(false)}
          >
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              setShowDeleteModal(false)
              await confirmDelete()
            }}
          >
            Supprimer
          </button>
        </div>
      </Modal>
    </>
  )
}

type Tone = 'ok' | 'warn' | 'info' | 'crit'

function messageTone(message: string): Tone {
  if (message.startsWith('✓')) return 'ok'
  if (message.startsWith('⚠️')) return 'warn'
  if (message.startsWith('ℹ️')) return 'info'
  return 'crit'
}

const ALERT_CLASS: Record<Tone, string> = {
  ok: 'alert-ok',
  warn: 'alert-warn',
  info: 'alert-info',
  crit: 'alert-crit',
}

const ALERT_ICON: Record<Tone, IconName> = {
  ok: 'check',
  warn: 'alert',
  info: 'info',
  crit: 'alert',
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
