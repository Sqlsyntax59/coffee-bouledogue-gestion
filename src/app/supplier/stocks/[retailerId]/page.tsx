'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
function thumbUrl(path: string | null): string | null {
  if (!path) return null
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`
}

export default function RetailerStockDetailPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <StockDetailContent />
    </AuthGuard>
  )
}

function StockDetailContent() {
  const router = useRouter()
  const params = useParams()
  const retailerId = params.retailerId as string

  const [retailer, setRetailer] = useState<any>(null)
  const [stocks, setStocks] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        // Load retailer info
        const { data: ret, error: rErr } = await supabase
          .from('retailers')
          .select('id, name')
          .eq('id', retailerId)
          .single()

        if (rErr) throw rErr
        setRetailer(ret)

        // Load current stock per product
        const { data: stockData, error: sErr } = await supabase
          .from('vw_current_stock')
          .select('product_id, qty_on_hand')
          .eq('retailer_id', retailerId)

        if (sErr) throw sErr

        // Enrich with product details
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
      } finally {
        setLoadingData(false)
      }
    }
    load()
  }, [retailerId])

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
      <div className="max-w-4xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Stock: {retailer?.name}</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm">
          <Link href="/supplier/stocks" className="text-violet-400 hover:underline">← Retour</Link>
          <Link href={`/supplier/stocks/${retailerId}/ledger`} className="text-violet-400 hover:underline">
            Voir ledger
          </Link>
        </nav>

        <div>
          <h2 className="font-semibold mb-2">Stock actuel par produit</h2>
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
