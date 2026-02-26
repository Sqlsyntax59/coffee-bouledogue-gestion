'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavSupplier from '@/components/NavSupplier'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'
import { thumbUrl } from '@/lib/thumbUrl'

export default function ConsignmentsPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <ConsignmentsContent />
    </AuthGuard>
  )
}

function ConsignmentsContent() {
  const router = useRouter()
  const [retailers, setRetailers] = useState<any[]>([])
  const [products, setProducts] = useState<any[]>([])
  const [consignments, setConsignments] = useState<any[]>([])
  const [retailerId, setRetailerId] = useState('')
  const [deliveredAt, setDeliveredAt] = useState('')
  const [note, setNote] = useState('')
  const [items, setItems] = useState<{ product_id: string; qty: number }[]>([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [cPage, setCPage] = useState(0)
  const PAGE_SIZE = 20

  useEffect(() => {
    load()
  }, [])

  async function load() {
    try {
      const { data: r } = await supabase.from('retailers').select('*').order('name')
      setRetailers(r || [])
      const { data: p } = await supabase.from('products').select('*').eq('is_active', true).order('sku')
      setProducts(p || [])
      await loadConsignments()
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingData(false)
    }
  }

  useEffect(() => {
    if (!loadingData) loadConsignments()
  }, [cPage])

  async function loadConsignments() {
    const from = cPage * PAGE_SIZE
    const to = from + PAGE_SIZE - 1
    const { data } = await supabase
      .from('consignments')
      .select(`
        id,
        retailer_id,
        delivered_at,
        note,
        status,
        posted_at,
        cancelled_at,
        cancel_reason,
        retailers(name),
        consignment_items(qty_delivered, products(sku, name, thumbnail_path))
      `)
      .order('delivered_at', { ascending: false })
      .range(from, to)

    setConsignments(data || [])
  }

  function addItem() {
    setItems([...items, { product_id: '', qty: 0 }])
  }

  function removeItem(idx: number) {
    setItems(items.filter((_, i) => i !== idx))
  }

  function updateItem(idx: number, field: 'product_id' | 'qty', value: any) {
    const updated = [...items]
    ;(updated[idx] as any)[field] = value
    setItems(updated)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    setLoading(true)
    if (!retailerId || !deliveredAt || items.length === 0) {
      setMessage('Veuillez remplir tous les champs et ajouter au moins un produit')
      setLoading(false)
      return
    }

    try {
      const itemsData = items.map((it) => ({
        product_id: it.product_id,
        qty_delivered: it.qty,
      }))

      const { error: rpcErr } = await supabase.rpc('create_consignment', {
        p_retailer_id: retailerId,
        p_delivered_at: deliveredAt,
        p_note: note || null,
        p_items: itemsData,
      })
      if (rpcErr) throw rpcErr

      setMessage('✓ Livraison créée (DRAFT - cliquer "Poster" pour valider le stock)')
      setTimeout(() => setMessage(''), 5000)
      setRetailerId('')
      setDeliveredAt('')
      setNote('')
      setItems([])
      setCPage(0)
      await loadConsignments()
    } catch (err: any) {
      console.error(err)
      setMessage(`Erreur: ${err.message || 'Échec de la création'}`)
    } finally {
      setLoading(false)
    }
  }

  async function handlePost(consignmentId: string) {
    setActionLoading(consignmentId)
    setMessage('')
    try {
      const { error } = await supabase.rpc('post_consignment', {
        p_consignment_id: consignmentId
      })
      if (error) throw error
      setMessage('✓ Consignation postée - le stock est maintenant visible chez le retailer')
      setTimeout(() => setMessage(''), 3000)
      await loadConsignments()
    } catch (err: any) {
      console.error(err)
      setMessage(`Erreur: ${err.message || 'Échec du post'}`)
    } finally {
      setActionLoading(null)
    }
  }

  async function handleCancel(consignmentId: string) {
    const reason = prompt('Raison de l\'annulation :')
    if (!reason) return

    setActionLoading(consignmentId)
    setMessage('')
    try {
      const { error } = await supabase.rpc('cancel_consignment', {
        p_consignment_id: consignmentId,
        p_reason: reason
      })
      if (error) throw error
      setMessage('✓ Consignation annulée')
      setTimeout(() => setMessage(''), 3000)
      await loadConsignments()
    } catch (err: any) {
      console.error(err)
      setMessage(`Erreur: ${err.message || 'Échec de l\'annulation'}`)
    } finally {
      setActionLoading(null)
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
      <div className="max-w-6xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Livraisons</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavSupplier />

        {/* Form Create */}
        <form onSubmit={handleSubmit} className="space-y-4 mb-8 pb-8 border-b">
          <h2 className="font-semibold">Nouvelle Livraison</h2>

          <div>
            <label className="block text-sm font-medium mb-1">Retailer</label>
            <select
              value={retailerId}
              onChange={(e) => setRetailerId(e.target.value)}
              required
              className="w-full border px-3 py-2 rounded"
            >
              <option value="">-- Sélectionner --</option>
              {retailers.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Date de livraison</label>
            <input
              type="date"
              value={deliveredAt}
              onChange={(e) => setDeliveredAt(e.target.value)}
              required
              className="w-full border px-3 py-2 rounded"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Note (optionnel)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full border px-3 py-2 rounded"
            />
          </div>

          <div>
            <h3 className="font-semibold mb-2">Produits livrés</h3>
            {items.map((item, idx) => {
              const selectedProduct = products.find((p) => p.id === item.product_id)
              return (
              <div key={idx} className="flex gap-2 mb-2 items-center">
                <div className="w-8 h-8 rounded bg-gray-100 overflow-hidden flex-shrink-0">
                  {selectedProduct?.thumbnail_path ? (
                    <img src={thumbUrl(selectedProduct.thumbnail_path)!} alt={selectedProduct.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-300">
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                    </div>
                  )}
                </div>
                <select
                  value={item.product_id}
                  onChange={(e) => updateItem(idx, 'product_id', e.target.value)}
                  required
                  className="flex-1 border px-3 py-2 rounded text-sm"
                >
                  <option value="">-- Produit --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  value={item.qty}
                  onChange={(e) => updateItem(idx, 'qty', parseInt(e.target.value) || 0)}
                  required
                  placeholder="Qté"
                  className="w-24 border px-3 py-2 rounded text-sm"
                />
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  className="text-red-600 text-sm hover:underline"
                >
                  Supprimer
                </button>
              </div>
              )
            })}
            <button
              type="button"
              onClick={addItem}
              className="text-sm text-violet-400 hover:underline"
            >
              + Ajouter un produit
            </button>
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
                Création...
              </>
            ) : (
              'Créer la livraison (DRAFT)'
            )}
          </button>
        </form>

        {/* List Consignments */}
        <div>
          <h2 className="font-semibold text-lg mb-4">Livraisons récentes</h2>

          {consignments.length === 0 && (
            <p className="text-sm text-gray-600">Aucune livraison</p>
          )}

          <div className="flex justify-between items-center mb-4">
            <span className="text-sm text-gray-600">Page {cPage + 1}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setCPage((p) => Math.max(0, p - 1))}
                disabled={cPage === 0}
                className="px-3 py-1 text-sm border rounded disabled:opacity-30"
              >
                ← Précédent
              </button>
              <button
                onClick={() => setCPage((p) => p + 1)}
                disabled={consignments.length < PAGE_SIZE}
                className="px-3 py-1 text-sm border rounded disabled:opacity-30"
              >
                Suivant →
              </button>
            </div>
          </div>

          {consignments.map((c) => (
            <div key={c.id} className="border rounded p-4 mb-4">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <p className="font-semibold">{(c.retailers as any)?.name}</p>
                  <p className="text-sm text-gray-600">
                    Livraison: {new Date(c.delivered_at).toLocaleDateString('fr-FR')}
                  </p>
                  {c.note && <p className="text-sm text-gray-600">Note: {c.note}</p>}
                </div>
                <div className="text-right">
                  <span className={`inline-block px-3 py-1 rounded text-xs font-semibold ${
                    c.status === 'DRAFT' ? 'bg-yellow-100 text-yellow-800' :
                    c.status === 'POSTED' ? 'bg-green-100 text-green-800' :
                    'bg-gray-100 text-gray-800'
                  }`}>
                    {c.status}
                  </span>
                  {c.status === 'POSTED' && c.posted_at && (
                    <p className="text-xs text-gray-600 mt-1">
                      Posté: {new Date(c.posted_at).toLocaleString('fr-FR')}
                    </p>
                  )}
                  {c.status === 'CANCELLED' && c.cancelled_at && (
                    <p className="text-xs text-gray-600 mt-1">
                      Annulé: {new Date(c.cancelled_at).toLocaleString('fr-FR')}
                    </p>
                  )}
                </div>
              </div>

              <div className="mb-3">
                <p className="text-sm font-medium mb-1">Produits:</p>
                <ul className="text-sm space-y-1">
                  {(c.consignment_items as any[]).map((item: any, idx: number) => (
                    <li key={idx} className="flex items-center gap-2 text-gray-700">
                      <div className="w-6 h-6 rounded bg-gray-100 overflow-hidden flex-shrink-0">
                        {item.products.thumbnail_path ? (
                          <img src={thumbUrl(item.products.thumbnail_path)!} alt={item.products.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-gray-300">
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                          </div>
                        )}
                      </div>
                      {item.products.sku} - {item.products.name} × {item.qty_delivered}
                    </li>
                  ))}
                </ul>
              </div>

              {c.cancel_reason && (
                <div className="bg-red-50 border border-red-200 rounded p-2 mb-3">
                  <p className="text-sm text-red-800">
                    <strong>Raison annulation:</strong> {c.cancel_reason}
                  </p>
                </div>
              )}

              <div className="flex gap-2">
                {c.status === 'DRAFT' && (
                  <>
                    <button
                      onClick={() => handlePost(c.id)}
                      disabled={actionLoading === c.id}
                      className="px-4 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
                    >
                      {actionLoading === c.id ? (
                        <>
                          <div className="inline-block animate-spin rounded-full h-3 w-3 border-b-2 border-white mr-2"></div>
                          Posting...
                        </>
                      ) : (
                        '✓ Poster (valider le stock)'
                      )}
                    </button>
                    <button
                      onClick={() => handleCancel(c.id)}
                      disabled={actionLoading === c.id}
                      className="px-4 py-2 bg-red-600 text-white text-sm rounded hover:bg-red-700 disabled:opacity-50"
                    >
                      ✕ Annuler
                    </button>
                  </>
                )}
                {c.status === 'POSTED' && (
                  <button
                    onClick={() => handleCancel(c.id)}
                    disabled={actionLoading === c.id}
                    className="px-4 py-2 bg-orange-600 text-white text-sm rounded hover:bg-orange-700 disabled:opacity-50"
                  >
                    ⎌ Annuler (reversal)
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
