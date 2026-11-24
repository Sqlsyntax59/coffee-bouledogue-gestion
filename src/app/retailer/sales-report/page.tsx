'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavRetailer from '@/components/NavRetailer'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'
import { thumbUrl } from '@/lib/thumbUrl'

export default function RetailerSalesReportPage() {
  return (
    <AuthGuard allowedRoles={['retailer']}>
      <SalesReportContent />
    </AuthGuard>
  )
}

function SalesReportContent() {
  const router = useRouter()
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

  async function handleDeleteExisting() {
    if (!existingReport) return

    const confirm = window.confirm(
      'Voulez-vous vraiment supprimer ce rapport de ventes ?\n\n' +
      'ATTENTION: Cela annulera les mouvements de stock correspondants et le stock sera recalculé.'
    )

    if (!confirm) return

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

  async function handleLogout() {
    await signOut()
    router.push('/login')
  }

  if (loadingData) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-violet-500 mb-2"></div>
          <p className="text-sm text-gray-400">Chargement...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen p-4">
      <div className="max-w-2xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Déclaration Ventes Mensuelle</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavRetailer />

        {existingReport && (
          <div className="mb-6 bg-yellow-50 border border-yellow-300 rounded p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold text-yellow-800">⚠️ Rapport existant pour cette période</p>
                <p className="text-sm text-yellow-700 mt-1">
                  Créé le {new Date(existingReport.created_at).toLocaleString('fr-FR')}
                </p>
                <p className="text-sm text-yellow-700 mt-2">
                  Les valeurs ci-dessous sont affichées en lecture seule.
                </p>
              </div>
              <button
                onClick={handleDeleteExisting}
                disabled={loading}
                className="px-3 py-1 bg-red-600 text-white text-sm rounded hover:bg-red-700 disabled:opacity-50"
              >
                Supprimer
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Période début</label>
              <input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                required
                className="w-full border px-3 py-2 rounded"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Période fin</label>
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                required
                className="w-full border px-3 py-2 rounded"
              />
            </div>
          </div>

          {checkingReport && (
            <p className="text-xs text-gray-600">Vérification rapport existant...</p>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">Note (optionnel)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Semaine calme"
              className="w-full border px-3 py-2 rounded"
              disabled={!!existingReport}
            />
          </div>

          <div>
            <h2 className="font-semibold mb-2">Produits vendus</h2>
            <p className="text-xs text-gray-600 mb-2">
              {existingReport ? 'Valeurs du rapport existant (lecture seule)' : 'Saisissez rapidement les quantités vendues'}
            </p>
            {stocks.length === 0 && <p className="text-sm text-gray-600">Aucun produit en stock</p>}
            {stocks.map((s) => (
              <div key={s.product_id} className="flex items-center gap-3 mb-2">
                <div className="w-8 h-8 rounded bg-gray-100 overflow-hidden flex-shrink-0">
                  {s.thumbnail_path ? (
                    <img src={thumbUrl(s.thumbnail_path)!} alt={s.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-300">
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                    </div>
                  )}
                </div>
                <span className="flex-1 text-sm">
                  {s.sku} - {s.name}
                  <span className="text-xs text-gray-500 ml-2">(stock: {s.qty_on_hand})</span>
                </span>
                <input
                  type="number"
                  min="0"
                  max={existingReport ? undefined : s.qty_on_hand}
                  placeholder="Qté vendue"
                  value={sales[s.product_id] ?? ''}
                  onChange={(e) =>
                    setSales({ ...sales, [s.product_id]: parseInt(e.target.value) || 0 })
                  }
                  className="w-24 border px-2 py-1 rounded text-sm"
                  disabled={!!existingReport}
                />
              </div>
            ))}
          </div>

          {message && (
            <div className={`text-sm p-3 rounded ${
              message.startsWith('✓') ? 'bg-green-50 text-green-700 border border-green-200' :
              message.startsWith('⚠️') || message.startsWith('ℹ️') ? 'bg-yellow-50 text-yellow-700 border border-yellow-200' :
              'bg-red-50 text-red-700 border border-red-200'
            }`}>
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-violet-600 text-white py-2 rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {loading ? (
              <>
                <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                Enregistrement...
              </>
            ) : (
              'Enregistrer les ventes'
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
