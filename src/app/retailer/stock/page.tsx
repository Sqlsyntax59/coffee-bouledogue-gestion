'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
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
          <h1 className="text-2xl font-bold">Mon Stock Actuel</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm flex-wrap">
          <Link href="/retailer/stock" className="text-blue-600 font-semibold">Stock</Link>
          <Link href="/retailer/sales-report" className="text-blue-600 hover:underline">Ventes</Link>
          <Link href="/retailer/adjustments" className="text-blue-600 hover:underline">Ajustements</Link>
          <Link href="/retailer/ledger" className="text-blue-600 hover:underline">Ledger</Link>
          <Link href="/retailer" className="text-blue-600 hover:underline">Déclaration (Audit)</Link>
        </nav>

        <div>
          <h2 className="font-semibold mb-2">Stock par produit (source: ledger)</h2>
          {stocks.length === 0 && <p className="text-sm text-gray-600">Aucun stock</p>}
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-gray-100">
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
