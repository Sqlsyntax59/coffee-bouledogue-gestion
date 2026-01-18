'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'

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

  useEffect(() => {
    async function init() {
      try {
        const profile = await fetchMyProfile()
        if (profile?.retailer_id) {
          setRetailerId(profile.retailer_id)
          await loadStock(profile.retailer_id)
        }

        // Default: last week
        const now = new Date()
        const weekAgo = new Date()
        weekAgo.setDate(weekAgo.getDate() - 7)
        setPeriodStart(weekAgo.toISOString().split('T')[0])
        setPeriodEnd(now.toISOString().split('T')[0])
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
      const { data: stockData } = await supabase
        .from('vw_current_stock')
        .select('product_id, qty_on_hand')
        .eq('retailer_id', rid)

      const productIds = stockData?.map((s) => s.product_id) || []

      if (productIds.length > 0) {
        const { data: products } = await supabase
          .from('products')
          .select('id, sku, name')
          .in('id', productIds)

        const enriched = stockData?.map((s) => {
          const product = products?.find((p) => p.id === s.product_id)
          return {
            ...s,
            sku: product?.sku || '',
            name: product?.name || '',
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
      setTimeout(() => setMessage(''), 3000)
      setSales({})
      setNote('')
      // Reload stock
      await loadStock(retailerId)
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

      if (errorMsg.toLowerCase().includes('insufficient stock') || errorMsg.includes('Stock insuffisant')) {
        setMessage(`Erreur: Stock insuffisant - vérifiez votre stock actuel`)
      } else {
        setMessage(`Erreur: ${errorMsg}`)
      }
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
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-2"></div>
          <p className="text-sm text-gray-600">Chargement...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-2xl mx-auto bg-white p-6 rounded shadow">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Déclaration Ventes Hebdomadaire</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm flex-wrap">
          <Link href="/retailer/stock" className="text-blue-600 hover:underline">Stock</Link>
          <Link href="/retailer/sales-report" className="text-blue-600 font-semibold">Ventes</Link>
          <Link href="/retailer/adjustments" className="text-blue-600 hover:underline">Ajustements</Link>
          <Link href="/retailer/ledger" className="text-blue-600 hover:underline">Ledger</Link>
          <Link href="/retailer" className="text-blue-600 hover:underline">Déclaration (Audit)</Link>
        </nav>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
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

          <div>
            <label className="block text-sm font-medium mb-1">Note (optionnel)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Semaine calme"
              className="w-full border px-3 py-2 rounded"
            />
          </div>

          <div>
            <h2 className="font-semibold mb-2">Produits vendus</h2>
            <p className="text-xs text-gray-600 mb-2">Saisissez rapidement les quantités vendues</p>
            {stocks.length === 0 && <p className="text-sm text-gray-600">Aucun produit en stock</p>}
            {stocks.map((s) => (
              <div key={s.product_id} className="flex items-center gap-4 mb-2">
                <span className="flex-1 text-sm">
                  {s.sku} - {s.name}
                  <span className="text-xs text-gray-500 ml-2">(stock: {s.qty_on_hand})</span>
                </span>
                <input
                  type="number"
                  min="0"
                  max={s.qty_on_hand}
                  placeholder="Qté vendue"
                  value={sales[s.product_id] ?? ''}
                  onChange={(e) =>
                    setSales({ ...sales, [s.product_id]: parseInt(e.target.value) || 0 })
                  }
                  className="w-24 border px-2 py-1 rounded text-sm"
                />
              </div>
            ))}
          </div>

          {message && (
            <p className={`text-sm ${message.startsWith('✓') ? 'text-green-600' : 'text-red-600'}`}>
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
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
