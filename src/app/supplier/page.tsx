'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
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
  const [period, setPeriod] = useState('')
  const [retailers, setRetailers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const now = new Date()
    const yyyy = now.getFullYear()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    setPeriod(`${yyyy}-${mm}`)
  }, [])

  useEffect(() => {
    if (!period) return
    loadRetailers()
  }, [period])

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

      // Fetch declarations for this period
      const { data: declarations } = await supabase
        .from('stock_declarations')
        .select('retailer_id, created_at')
        .eq('period', period)

      const declMap = new Map()
      declarations?.forEach((d) => declMap.set(d.retailer_id, d))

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
        declaration: declMap.get(r.id) || null,
        totalStock: stockMap.get(r.id) || 0,
      }))

      setRetailers(enriched || [])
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
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-5xl mx-auto bg-white p-6 rounded shadow">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Dashboard Fournisseur</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm flex-wrap">
          <Link href="/supplier" className="text-blue-600 font-semibold">Dashboard</Link>
          <Link href="/supplier/retailers" className="text-blue-600 hover:underline">Retailers</Link>
          <Link href="/supplier/products" className="text-blue-600 hover:underline">Produits</Link>
          <Link href="/supplier/consignments" className="text-blue-600 hover:underline">Livraisons</Link>
          <Link href="/supplier/stocks" className="text-blue-600 hover:underline">Stocks</Link>
          <Link href="/supplier/export" className="text-blue-600 hover:underline">Export CSV</Link>
        </nav>

        <div className="mb-6">
          <label className="block text-sm font-medium mb-1">Période (déclarations mensuelles)</label>
          <input
            type="text"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            pattern="\d{4}-\d{2}"
            className="border px-3 py-2 rounded"
          />
        </div>

        <div>
          <h2 className="font-semibold text-lg mb-3">Retailers - Vue d'ensemble</h2>

          {loading && (
            <div className="text-center py-8">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-2"></div>
              <p className="text-sm text-gray-600">Chargement...</p>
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
                      <h3 className="font-semibold text-lg">{r.name}</h3>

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
                          className="text-xs text-blue-600 hover:underline ml-2"
                        >
                          → Voir détail
                        </Link>
                      </div>

                      {/* Déclaration mensuelle (audit legacy) */}
                      <div className="mt-1 text-sm">
                        <span className="text-gray-600">Déclaration mensuelle ({period}):</span>
                        {r.declaration ? (
                          <span className="text-green-600 ml-2">
                            ✓ Déclaré le {new Date(r.declaration.created_at).toLocaleDateString('fr-FR')}
                          </span>
                        ) : (
                          <span className="text-orange-600 font-semibold ml-2">
                            ⚠ Non déclaré (optionnel)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions rapides */}
                  <div className="mt-3 pt-3 border-t flex gap-2 text-xs">
                    <Link
                      href={`/supplier/stocks/${r.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      📊 Stock détaillé
                    </Link>
                    <span className="text-gray-300">|</span>
                    <Link
                      href={`/supplier/stocks/${r.id}/ledger`}
                      className="text-blue-600 hover:underline"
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
        <div className="mt-6 bg-blue-50 border border-blue-200 rounded p-4">
          <p className="text-sm text-blue-800">
            <strong>ℹ️ Stock actuel :</strong> Calculé automatiquement depuis le système ledger (livraisons - ventes - ajustements).
          </p>
          <p className="text-sm text-blue-800 mt-1">
            <strong>📋 Déclaration mensuelle :</strong> Snapshot d'audit optionnel (legacy) pour comparer stock physique vs ledger.
          </p>
        </div>
      </div>
    </div>
  )
}
