'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavRetailer from '@/components/NavRetailer'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile, signOut } from '@/lib/auth'
import { thumbUrl } from '@/lib/thumbUrl'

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
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const [history, setHistory] = useState<any[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  // Close dropdown on click outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  useEffect(() => {
    async function init() {
      try {
        const profile = await fetchMyProfile()
        if (profile?.retailer_id) {
          setRetailerId(profile.retailer_id)
          await loadStock(profile.retailer_id)
          await loadHistory(profile.retailer_id)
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

  async function loadHistory(rid: string) {
    setHistoryLoading(true)
    try {
      const { data: mvts } = await supabase
        .from('stock_movements')
        .select('id, product_id, qty_delta, note, created_at')
        .eq('retailer_id', rid)
        .eq('movement_type', 'ADJUSTMENT')
        .order('created_at', { ascending: false })
        .limit(20)

      const productIds = [...new Set(mvts?.map((m) => m.product_id) || [])]
      const { data: products } = await supabase
        .from('products')
        .select('id, sku, name')
        .in('id', productIds.length > 0 ? productIds : ['00000000-0000-0000-0000-000000000000'])

      setHistory(
        mvts?.map((m) => {
          const p = products?.find((pr) => pr.id === m.product_id)
          return { ...m, sku: p?.sku || '', productName: p?.name || '' }
        }) || []
      )
    } catch (err) {
      console.error(err)
    } finally {
      setHistoryLoading(false)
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
      // Reload stock + history
      await loadStock(retailerId)
      await loadHistory(retailerId)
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
          <h1 className="text-2xl font-bold">Ajustements (Casse/Perte)</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavRetailer />

        <form onSubmit={handleSubmit} className="space-y-4">
          <div ref={dropdownRef} className="relative">
            <label className="block text-sm font-medium mb-1">Produit</label>
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="w-full border px-3 py-2 rounded text-left flex items-center gap-2 bg-white"
            >
              {productId ? (() => {
                const sel = stocks.find((s) => s.product_id === productId)
                if (!sel) return '-- Sélectionner --'
                return (
                  <>
                    <div className="w-6 h-6 rounded bg-gray-100 overflow-hidden flex-shrink-0">
                      {sel.thumbnail_path ? (
                        <img src={thumbUrl(sel.thumbnail_path)!} alt={sel.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-300">
                          <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                        </div>
                      )}
                    </div>
                    <span className="text-sm">{sel.sku} - {sel.name} (stock: {sel.qty_on_hand})</span>
                  </>
                )
              })() : <span className="text-gray-400">-- Sélectionner --</span>}
            </button>
            {dropdownOpen && (
              <div className="absolute z-10 w-full mt-1 bg-white border rounded shadow-lg max-h-60 overflow-y-auto">
                {stocks.map((s) => (
                  <button
                    key={s.product_id}
                    type="button"
                    onClick={() => { setProductId(s.product_id); setDropdownOpen(false) }}
                    className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-violet-50 ${productId === s.product_id ? 'bg-violet-100' : ''}`}
                  >
                    <div className="w-7 h-7 rounded bg-gray-100 overflow-hidden flex-shrink-0">
                      {s.thumbnail_path ? (
                        <img src={thumbUrl(s.thumbnail_path)!} alt={s.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-300">
                          <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                        </div>
                      )}
                    </div>
                    <span className="text-sm">{s.sku} - {s.name} (stock: {s.qty_on_hand})</span>
                  </button>
                ))}
              </div>
            )}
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
            className="w-full bg-violet-600 text-white py-2 rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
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

        {/* Historique ajustements */}
        <div className="mt-8 pt-6 border-t">
          <h2 className="font-semibold text-lg mb-3">Historique des ajustements</h2>
          {historyLoading && <p className="text-sm text-gray-400">Chargement...</p>}
          {!historyLoading && history.length === 0 && (
            <p className="text-sm text-gray-600">Aucun ajustement enregistré</p>
          )}
          {!historyLoading && history.length > 0 && (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-bd-card text-white">
                  <th className="border p-2 text-left">Date</th>
                  <th className="border p-2 text-left">Produit</th>
                  <th className="border p-2 text-right">Delta</th>
                  <th className="border p-2 text-left">Raison</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="border p-2">{new Date(h.created_at).toLocaleString('fr-FR')}</td>
                    <td className="border p-2">{h.sku} - {h.productName}</td>
                    <td className={`border p-2 text-right font-semibold ${h.qty_delta >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {h.qty_delta >= 0 ? '+' : ''}{h.qty_delta}
                    </td>
                    <td className="border p-2 text-xs text-gray-600">{h.note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
