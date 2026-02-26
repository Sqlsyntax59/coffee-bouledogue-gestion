'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import NavSupplier from '@/components/NavSupplier'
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

        // Single query for all retailers stock
        const { data: allStock } = await supabase
          .from('vw_current_stock')
          .select('retailer_id, qty_on_hand')

        const stockMap = new Map<string, number>()
        allStock?.forEach((s) => {
          stockMap.set(s.retailer_id, (stockMap.get(s.retailer_id) || 0) + (s.qty_on_hand || 0))
        })

        const enriched = (retailersList || []).map((r) => ({
          ...r,
          totalQty: stockMap.get(r.id) || 0,
        }))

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
          <h1 className="text-2xl font-bold">Stocks par Retailer</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavSupplier />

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
