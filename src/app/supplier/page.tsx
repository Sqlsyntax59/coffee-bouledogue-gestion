'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import NavSupplier from '@/components/NavSupplier'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

export default function SupplierPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <SupplierContent />
    </AuthGuard>
  )
}

function SupplierContent() {
  const router = useRouter()
  const [retailers, setRetailers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [missingReports, setMissingReports] = useState<Set<string>>(new Set())

  useEffect(() => {
    loadRetailers()
  }, [])

  async function loadRetailers() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('retailers')
        .select('id, name')
        .order('name')

      if (error) {
        console.error(error)
        return
      }

      // Fetch current stock for all retailers (from ledger)
      const { data: stockData } = await supabase
        .from('vw_current_stock')
        .select('retailer_id, qty_on_hand')

      const stockMap = new Map()
      stockData?.forEach((s) => {
        const current = stockMap.get(s.retailer_id) || 0
        stockMap.set(s.retailer_id, current + (s.qty_on_hand || 0))
      })

      const enriched = data?.map((r) => ({
        ...r,
        totalStock: stockMap.get(r.id) || 0,
      }))

      setRetailers(enriched || [])

      // Check missing monthly reports (previous month)
      const now = new Date()
      const firstDayPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const firstDayCurrent = new Date(now.getFullYear(), now.getMonth(), 1)
      const { data: reports } = await supabase
        .from('sales_reports')
        .select('retailer_id')
        .gte('period_start', firstDayPrev.toISOString().split('T')[0])
        .lt('period_start', firstDayCurrent.toISOString().split('T')[0])

      const reportedIds = new Set(reports?.map((r) => r.retailer_id) || [])
      const activeIds = (data || []).map((r) => r.id)
      setMissingReports(new Set(activeIds.filter((id) => !reportedIds.has(id))))
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  async function handleLogout() {
    await signOut()
    router.push('/login')
  }

  return (
    <div className="min-h-screen p-4">
      <div className="max-w-5xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Dashboard Fournisseur</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavSupplier />

        {!loading && missingReports.size > 0 && (
          <div className="mb-4 bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-sm text-red-800 font-medium">
              {missingReports.size} retailer{missingReports.size > 1 ? 's' : ''} n'{missingReports.size > 1 ? 'ont' : 'a'} pas soumis de déclaration le mois dernier.
            </p>
          </div>
        )}

        <div>
          <h2 className="font-semibold text-lg mb-3">Retailers - Vue d'ensemble</h2>

          {loading && (
            <div className="text-center py-8">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-violet-500 mb-2"></div>
              <p className="text-sm text-gray-400">Chargement...</p>
            </div>
          )}

          {!loading && retailers.length === 0 && (
            <p className="text-sm text-gray-600">Aucun retailer</p>
          )}

          {!loading && retailers.length > 0 && (
            <div className="space-y-3">
              {retailers.map((r) => (
                <div key={r.id} className="border rounded-lg p-4 hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-lg">{r.name}</h3>
                        {missingReports.has(r.id) && (
                          <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs rounded-full font-medium">
                            Déclaration manquante
                          </span>
                        )}
                      </div>

                      {/* Stock Ledger (temps réel) */}
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-sm text-gray-600">Stock actuel (ledger):</span>
                        <span className={`font-semibold text-lg ${
                          r.totalStock > 0 ? 'text-green-600' : 'text-gray-400'
                        }`}>
                          {r.totalStock} unités
                        </span>
                        <Link
                          href={`/supplier/stocks/${r.id}`}
                          className="text-xs text-violet-400 hover:underline ml-2"
                        >
                          → Voir détail
                        </Link>
                      </div>

                    </div>
                  </div>

                  {/* Actions rapides */}
                  <div className="mt-3 pt-3 border-t flex gap-2 text-xs">
                    <Link
                      href={`/supplier/stocks/${r.id}`}
                      className="text-violet-400 hover:underline"
                    >
                      📊 Stock détaillé
                    </Link>
                    <span className="text-gray-300">|</span>
                    <Link
                      href={`/supplier/stocks/${r.id}/ledger`}
                      className="text-violet-400 hover:underline"
                    >
                      📖 Historique ledger
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Info box */}
        <div className="mt-6 bg-violet-50 border border-violet-200 rounded p-4">
          <p className="text-sm text-violet-800">
            <strong>ℹ️ Stock actuel :</strong> Calculé automatiquement depuis le système ledger (livraisons - ventes - ajustements).
          </p>
        </div>
      </div>
    </div>
  )
}
