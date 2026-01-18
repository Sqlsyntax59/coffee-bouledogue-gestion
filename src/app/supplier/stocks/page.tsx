'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

export default function SupplierStocksPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <StocksContent />
    </AuthGuard>
  )
}

function StocksContent() {
  const router = useRouter()
  const [retailers, setRetailers] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        // Load retailers with current stock summary
        const { data: retailersList, error: rErr } = await supabase
          .from('retailers')
          .select('id, name')
          .eq('is_active', true)
          .order('name')

        if (rErr) throw rErr

        // For each retailer, get total stock value
        const enriched = await Promise.all(
          (retailersList || []).map(async (r) => {
            const { data: stock } = await supabase
              .from('vw_current_stock')
              .select('qty_on_hand')
              .eq('retailer_id', r.id)

            const totalQty = stock?.reduce((sum, s) => sum + (s.qty_on_hand || 0), 0) || 0

            return { ...r, totalQty }
          })
        )

        setRetailers(enriched)
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    load()
  }, [])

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
      <div className="max-w-4xl mx-auto bg-white p-6 rounded shadow">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Stocks par Retailer</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm flex-wrap">
          <Link href="/supplier" className="text-blue-600 hover:underline">Dashboard</Link>
          <Link href="/supplier/retailers" className="text-blue-600 hover:underline">Retailers</Link>
          <Link href="/supplier/products" className="text-blue-600 hover:underline">Produits</Link>
          <Link href="/supplier/consignments" className="text-blue-600 hover:underline">Livraisons</Link>
          <Link href="/supplier/stocks" className="text-blue-600 font-semibold">Stocks</Link>
          <Link href="/supplier/export" className="text-blue-600 hover:underline">Export CSV</Link>
        </nav>

        <div>
          <h2 className="font-semibold mb-2">Liste des retailers</h2>
          {retailers.length === 0 && <p className="text-sm text-gray-600">Aucun retailer actif</p>}
          <ul className="space-y-2">
            {retailers.map((r) => (
              <li key={r.id} className="border-b pb-2">
                <Link
                  href={`/supplier/stocks/${r.id}`}
                  className="flex justify-between items-center hover:bg-gray-50 p-2 rounded"
                >
                  <span className="font-medium">{r.name}</span>
                  <div className="text-sm text-gray-600">
                    Stock total: <span className="font-semibold">{r.totalQty}</span> unités
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
