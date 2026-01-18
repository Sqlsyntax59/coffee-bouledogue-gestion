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

  useEffect(() => {
    const now = new Date()
    const yyyy = now.getFullYear()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    setPeriod(`${yyyy}-${mm}`)
  }, [])

  useEffect(() => {
    if (!period) return
    async function loadRetailers() {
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

      const enriched = data?.map((r) => ({
        ...r,
        declaration: declMap.get(r.id) || null,
      }))

      setRetailers(enriched || [])
    }
    loadRetailers()
  }, [period])

  async function handleLogout() {
    await signOut()
    router.push('/login')
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-4xl mx-auto bg-white p-6 rounded shadow">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Dashboard Fournisseur</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm">
          <Link href="/supplier" className="text-blue-600 font-semibold">Dashboard</Link>
          <Link href="/supplier/products" className="text-blue-600 hover:underline">Produits</Link>
          <Link href="/supplier/consignments" className="text-blue-600 hover:underline">Livraisons</Link>
          <Link href="/supplier/export" className="text-blue-600 hover:underline">Export CSV</Link>
        </nav>

        <div className="mb-4">
          <label className="block text-sm font-medium mb-1">Période</label>
          <input
            type="text"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            pattern="\d{4}-\d{2}"
            className="border px-3 py-2 rounded"
          />
        </div>

        <div>
          <h2 className="font-semibold mb-2">Retailers et Déclarations</h2>
          {retailers.length === 0 && <p className="text-sm text-gray-600">Aucun retailer</p>}
          <ul className="space-y-2">
            {retailers.map((r) => (
              <li key={r.id} className="flex justify-between items-center border-b pb-2">
                <span>{r.name}</span>
                {r.declaration ? (
                  <span className="text-sm text-green-600">
                    Déclaré le {new Date(r.declaration.created_at).toLocaleDateString('fr-FR')}
                  </span>
                ) : (
                  <span className="text-sm text-red-600 font-semibold">⚠ Manquant</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
