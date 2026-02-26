'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavRetailer from '@/components/NavRetailer'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'
import { thumbUrl } from '@/lib/thumbUrl'

const movementLabels: Record<string, string> = {
  'CONSIGNMENT_POSTED': 'Livraison',
  'CONSIGNMENT_CANCELLED': 'Annulation livraison',
  'SALE': 'Vente',
  'ADJUSTMENT': 'Ajustement',
}

export default function RetailerLedgerPage() {
  return (
    <AuthGuard allowedRoles={['retailer']}>
      <LedgerContent />
    </AuthGuard>
  )
}

function LedgerContent() {
  const router = useRouter()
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

  async function handleLogout() {
    await signOut()
    router.push('/login')
  }

  if (loadingData && !retailerId) {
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
      <div className="max-w-4xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Mon Ledger</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavRetailer />

        <div className="flex gap-4 mb-4 items-end flex-wrap">
          <div>
            <label className="block text-sm font-medium mb-1">De</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="border px-3 py-2 rounded"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">À</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="border px-3 py-2 rounded"
            />
          </div>
          <button
            onClick={loadLedger}
            className="bg-violet-600 text-white px-4 py-2 rounded-lg hover:bg-violet-700"
          >
            Filtrer
          </button>
        </div>

        {loadingData ? (
          <div className="text-center py-8">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-violet-500 mb-2"></div>
            <p className="text-sm text-gray-400">Chargement...</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="flex justify-between items-center mb-2">
              <h2 className="font-semibold">Mouvements ({movements.length})</h2>
              <div className="flex gap-2 items-center">
                <button
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="px-3 py-1 text-sm border rounded disabled:opacity-30"
                >
                  ← Précédent
                </button>
                <span className="text-sm text-gray-600">Page {page + 1}</span>
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={movements.length < PAGE_SIZE}
                  className="px-3 py-1 text-sm border rounded disabled:opacity-30"
                >
                  Suivant →
                </button>
              </div>
            </div>
            {movements.length === 0 && <p className="text-sm text-gray-600">Aucun mouvement</p>}
            {movements.length > 0 && (
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-bd-card text-white">
                    <th className="border p-2 text-left w-10"></th>
                    <th className="border p-2 text-left">Date</th>
                    <th className="border p-2 text-left">SKU</th>
                    <th className="border p-2 text-left">Produit</th>
                    <th className="border p-2 text-left">Type</th>
                    <th className="border p-2 text-right">Delta</th>
                    <th className="border p-2 text-left">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="border p-2">
                        <div className="w-7 h-7 rounded bg-gray-100 overflow-hidden">
                          {m.thumbnail_path ? (
                            <img src={thumbUrl(m.thumbnail_path)!} alt={m.productName} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-300">
                              <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="border p-2">{new Date(m.created_at).toLocaleString('fr-FR')}</td>
                      <td className="border p-2">{m.sku}</td>
                      <td className="border p-2">{m.productName}</td>
                      <td className="border p-2 text-xs">{movementLabels[m.movement_type] || m.movement_type}</td>
                      <td className={`border p-2 text-right font-semibold ${m.qty_delta >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {m.qty_delta >= 0 ? '+' : ''}{m.qty_delta}
                      </td>
                      <td className="border p-2 text-xs text-gray-600">{m.note || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
