'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import NavRetailer from '@/components/NavRetailer'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
function thumbUrl(path: string | null): string | null {
  if (!path) return null
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`
}

export default function RetailerPage() {
  return (
    <AuthGuard allowedRoles={['retailer']}>
      <RetailerContent />
    </AuthGuard>
  )
}

function RetailerContent() {
  const router = useRouter()
  const [retailerId, setRetailerId] = useState<string | null>(null)
  const [period, setPeriod] = useState('')
  const [products, setProducts] = useState<any[]>([])
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    async function init() {
      try {
        const profile = await fetchMyProfile()
        if (profile?.retailer_id) {
          setRetailerId(profile.retailer_id)
        }
        // Default period: current month
        const now = new Date()
        const yyyy = now.getFullYear()
        const mm = String(now.getMonth() + 1).padStart(2, '0')
        setPeriod(`${yyyy}-${mm}`)
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    init()
  }, [])

  useEffect(() => {
    if (!retailerId) return
    async function loadProducts() {
      // Fetch products delivered to this retailer
      const { data, error } = await supabase
        .from('consignments')
        .select('consignment_items(product_id, products(id, sku, name, thumbnail_path))')
        .eq('retailer_id', retailerId)

      if (error) {
        console.error(error)
        return
      }

      // Extract unique products
      const productMap = new Map()
      data?.forEach((c: any) => {
        c.consignment_items?.forEach((ci: any) => {
          const p = ci.products
          if (p) productMap.set(p.id, p)
        })
      })
      setProducts(Array.from(productMap.values()))
    }
    loadProducts()
  }, [retailerId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    setLoading(true)
    if (!retailerId) {
      setLoading(false)
      return
    }

    try {
      // Upsert stock_declarations
      const { data: decl, error: declError } = await supabase
        .from('stock_declarations')
        .upsert({ retailer_id: retailerId, period }, { onConflict: 'retailer_id,period' })
        .select()
        .single()

      if (declError) throw declError

      // Delete existing items for this declaration
      await supabase
        .from('stock_declaration_items')
        .delete()
        .eq('declaration_id', decl.id)

      // Insert new items
      const items = products
        .filter((p) => quantities[p.id] !== undefined)
        .map((p) => ({
          declaration_id: decl.id,
          product_id: p.id,
          qty_on_hand: quantities[p.id],
        }))

      if (items.length > 0) {
        const { error: itemsError } = await supabase
          .from('stock_declaration_items')
          .insert(items)
        if (itemsError) throw itemsError
      }

      setMessage('✓ Déclaration enregistrée avec succès')
      setTimeout(() => setMessage(''), 3000)
    } catch (err: any) {
      console.error(err)
      setMessage(`Erreur: ${err.message || 'Échec de l\'enregistrement'}`)
    } finally {
      setLoading(false)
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
          <h1 className="text-2xl font-bold">Déclaration Mensuelle (Audit Snapshot)</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavRetailer />

        <div className="bg-yellow-50 border border-yellow-200 p-3 rounded mb-4">
          <p className="text-sm text-yellow-800">
            ⚠️ Cette déclaration est un <strong>snapshot d'audit</strong> uniquement. Le stock réel est géré via le ledger.
          </p>
          <p className="text-xs text-yellow-700 mt-1">
            Utilisez <Link href="/retailer/stock" className="underline">Stock</Link>,{' '}
            <Link href="/retailer/sales-report" className="underline">Ventes</Link>,{' '}
            <Link href="/retailer/adjustments" className="underline">Ajustements</Link> pour la gestion quotidienne.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Période (YYYY-MM)</label>
            <input
              type="text"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              pattern="\d{4}-\d{2}"
              required
              className="w-full border px-3 py-2 rounded"
            />
          </div>

          <div>
            <h2 className="font-semibold mb-2">Stock à déclarer (audit mensuel)</h2>
            {products.length === 0 && <p className="text-sm text-gray-600">Aucun produit trouvé</p>}
            {products.map((p) => (
              <div key={p.id} className="flex items-center gap-3 mb-2">
                <div className="w-8 h-8 rounded bg-gray-100 overflow-hidden flex-shrink-0">
                  {p.thumbnail_path ? (
                    <img src={thumbUrl(p.thumbnail_path)!} alt={p.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-300">
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                    </div>
                  )}
                </div>
                <span className="flex-1 text-sm">{p.sku} - {p.name}</span>
                <input
                  type="number"
                  min="0"
                  placeholder="Qté en stock"
                  value={quantities[p.id] ?? ''}
                  onChange={(e) =>
                    setQuantities({ ...quantities, [p.id]: parseInt(e.target.value) || 0 })
                  }
                  className="w-24 border px-2 py-1 rounded text-sm"
                />
              </div>
            ))}
          </div>

          {message && (
            <p className={`text-sm ${message.startsWith('✓') ? 'text-green-600' : 'text-red-600'}`}>
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-violet-600 text-white py-2 rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {loading ? (
              <>
                <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                Enregistrement...
              </>
            ) : (
              'Enregistrer la déclaration'
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
