'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavRetailer from '@/components/NavRetailer'
import HelpBubble from '@/components/HelpBubble'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'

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
    loadLedger()
  }, [retailerId, dateFrom, dateTo])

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
        .limit(200)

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
          <div className="flex items-center">
            <h1 className="text-2xl font-bold">Mon Ledger</h1>
            <HelpBubble text="Historique complet de tous les mouvements de stock : livraisons, ventes, corrections. Filtrez par date." />
          </div>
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
            <h2 className="font-semibold mb-2">Mouvements ({movements.length})</h2>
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
                      <td className="border p-2 text-xs">{m.movement_type}</td>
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
