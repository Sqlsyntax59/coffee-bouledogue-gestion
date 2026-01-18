'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'

export default function RetailerAdjustmentsPage() {
  return (
    <AuthGuard allowedRoles={['retailer']}>
      <AdjustmentsContent />
    </AuthGuard>
  )
}

function AdjustmentsContent() {
  const router = useRouter()
  const [retailerId, setRetailerId] = useState<string | null>(null)
  const [stocks, setStocks] = useState<any[]>([])
  const [productId, setProductId] = useState('')
  const [qtyDelta, setQtyDelta] = useState(0)
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    setLoading(true)

    if (!retailerId || !productId || qtyDelta === 0 || !reason) {
      setMessage('Veuillez remplir tous les champs')
      setLoading(false)
      return
    }

    try {
      const { error } = await supabase.rpc('create_adjustment', {
        p_retailer_id: retailerId,
        p_product_id: productId,
        p_qty_delta: qtyDelta,
        p_reason: reason,
      })

      if (error) throw error

      setMessage('✓ Ajustement enregistré avec succès')
      setTimeout(() => setMessage(''), 3000)
      setProductId('')
      setQtyDelta(0)
      setReason('')
      // Reload stock
      await loadStock(retailerId)
    } catch (err: any) {
      console.error(err)
      if (err.message?.includes('negative stock')) {
        setMessage(`Erreur: Cet ajustement rendrait le stock négatif`)
      } else {
        setMessage(`Erreur: ${err.message || 'Échec de l\'enregistrement'}`)
      }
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
          <h1 className="text-2xl font-bold">Ajustements (Casse/Perte)</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm flex-wrap">
          <Link href="/retailer/stock" className="text-blue-600 hover:underline">Stock</Link>
          <Link href="/retailer/sales-report" className="text-blue-600 hover:underline">Ventes</Link>
          <Link href="/retailer/adjustments" className="text-blue-600 font-semibold">Ajustements</Link>
          <Link href="/retailer/ledger" className="text-blue-600 hover:underline">Ledger</Link>
          <Link href="/retailer" className="text-blue-600 hover:underline">Déclaration (Audit)</Link>
        </nav>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Produit</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              required
              className="w-full border px-3 py-2 rounded"
            >
              <option value="">-- Sélectionner --</option>
              {stocks.map((s) => (
                <option key={s.product_id} value={s.product_id}>
                  {s.sku} - {s.name} (stock: {s.qty_on_hand})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Ajustement (positif = ajout, négatif = perte)
            </label>
            <input
              type="number"
              value={qtyDelta || ''}
              onChange={(e) => setQtyDelta(parseInt(e.target.value) || 0)}
              required
              placeholder="Ex: -2 pour casse de 2 unités"
              className="w-full border px-3 py-2 rounded"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Raison</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              placeholder="Ex: Casse lors du transport"
              className="w-full border px-3 py-2 rounded"
            />
          </div>

          {message && (
            <p className={`text-sm ${message.startsWith('✓') ? 'text-green-600' : 'text-red-600'}`}>
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {loading ? (
              <>
                <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                Enregistrement...
              </>
            ) : (
              'Enregistrer l\'ajustement'
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
