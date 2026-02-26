'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

const movementLabels: Record<string, string> = {
  'CONSIGNMENT_POSTED': 'Livraison',
  'CONSIGNMENT_CANCELLED': 'Annulation livraison',
  'SALE': 'Vente',
  'ADJUSTMENT': 'Ajustement',
}

export default function RetailerLedgerPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <LedgerContent />
    </AuthGuard>
  )
}

function LedgerContent() {
  const router = useRouter()
  const params = useParams()
  const retailerId = params.retailerId as string

  const [retailer, setRetailer] = useState<any>(null)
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
    if (!dateFrom || !dateTo) return
    setPage(0)
  }, [retailerId, dateFrom, dateTo])

  useEffect(() => {
    if (!dateFrom || !dateTo) return
    loadLedger()
  }, [retailerId, dateFrom, dateTo, page])

  async function loadLedger() {
    setLoadingData(true)
    try {
      // Load retailer
      const { data: ret } = await supabase
        .from('retailers')
        .select('id, name')
        .eq('id', retailerId)
        .single()
      setRetailer(ret)

      // Load movements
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
        .select('id, sku, name')
        .in('id', productIds)

      const enriched = mvts?.map((m) => {
        const product = products?.find((p) => p.id === m.product_id)
        return {
          ...m,
          sku: product?.sku || '',
          productName: product?.name || '',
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

  return (
    <div className="min-h-screen p-4">
      <div className="max-w-6xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Ledger: {retailer?.name}</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm">
          <Link href="/supplier/stocks" className="text-violet-400 hover:underline">← Stocks</Link>
          <Link href={`/supplier/stocks/${retailerId}`} className="text-violet-400 hover:underline">
            Stock actuel
          </Link>
        </nav>

        <div className="flex gap-4 mb-4 items-end">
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
