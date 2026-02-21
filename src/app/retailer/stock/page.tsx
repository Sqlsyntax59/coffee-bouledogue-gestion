'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavRetailer from '@/components/NavRetailer'
import HelpBubble from '@/components/HelpBubble'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'

export default function RetailerStockPage() {
  return (
    <AuthGuard allowedRoles={['retailer']}>
      <StockContent />
    </AuthGuard>
  )
}

function StockContent() {
  const router = useRouter()
  const [retailerId, setRetailerId] = useState<string | null>(null)
  const [stocks, setStocks] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    async function init() {
      try {
        const profile = await fetchMyProfile()
        if (profile?.retailer_id) {
          setRetailerId(profile.retailer_id)
          await loadStock(profile.retailer_id)
        }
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
          <div className="flex items-center">
            <h1 className="text-2xl font-bold">Mon Stock Actuel</h1>
            <HelpBubble text="Votre stock en temps réel, calculé automatiquement. Il se met à jour après chaque livraison, déclaration de ventes ou ajustement." />
          </div>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavRetailer />

        <div>
          <h2 className="font-semibold mb-2">Stock par produit (source: ledger)</h2>
          {stocks.length === 0 && <p className="text-sm text-gray-600">Aucun stock</p>}
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-bd-card text-white">
                <th className="border p-2 text-left">SKU</th>
                <th className="border p-2 text-left">Produit</th>
                <th className="border p-2 text-right">Quantité</th>
              </tr>
            </thead>
            <tbody>
              {stocks.map((s) => (
                <tr key={s.product_id}>
                  <td className="border p-2">{s.sku}</td>
                  <td className="border p-2">{s.name}</td>
                  <td className="border p-2 text-right font-semibold">{s.qty_on_hand}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
