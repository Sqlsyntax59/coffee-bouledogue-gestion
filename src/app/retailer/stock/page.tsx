'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavRetailer from '@/components/NavRetailer'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
function thumbUrl(path: string | null): string | null {
  if (!path) return null
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`
}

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
          <h1 className="text-2xl font-bold">Mon Stock Actuel</h1>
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
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-bd-card text-white">
                  <th className="border p-2 text-left w-12"></th>
                  <th className="border p-2 text-left">SKU</th>
                  <th className="border p-2 text-left">Produit</th>
                  <th className="border p-2 text-right">Quantité</th>
                </tr>
              </thead>
              <tbody>
                {stocks.map((s) => (
                  <tr key={s.product_id}>
                    <td className="border p-2">
                      <div className="w-8 h-8 rounded bg-gray-100 overflow-hidden">
                        {s.thumbnail_path ? (
                          <img src={thumbUrl(s.thumbnail_path)!} alt={s.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-gray-300">
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                          </div>
                        )}
                      </div>
                    </td>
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
    </div>
  )
}
