'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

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

  async function loadConsignments() {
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
        consignment_items(qty_delivered, products(sku, name))
      `)
      .order('delivered_at', { ascending: false })
      .limit(20)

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
      const { data: consignment, error: cErr } = await supabase
        .from('consignments')
        .insert({
          retailer_id: retailerId,
          delivered_at: deliveredAt,
          note: note || null,
        })
        .select()
        .single()

      if (cErr) throw cErr

      const itemsData = items.map((it) => ({
        consignment_id: consignment.id,
        product_id: it.product_id,
        qty_delivered: it.qty,
      }))

      const { error: iErr } = await supabase.from('consignment_items').insert(itemsData)
      if (iErr) throw iErr

      setMessage('✓ Livraison créée (DRAFT - cliquer "Poster" pour valider le stock)')
      setTimeout(() => setMessage(''), 5000)
      setRetailerId('')
      setDeliveredAt('')
      setNote('')
      setItems([])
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
      <div className="max-w-6xl mx-auto bg-white p-6 rounded shadow">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Livraisons</h1>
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
          <Link href="/supplier/consignments" className="text-blue-600 font-semibold">Livraisons</Link>
          <Link href="/supplier/stocks" className="text-blue-600 hover:underline">Stocks</Link>
          <Link href="/supplier/export" className="text-blue-600 hover:underline">Export CSV</Link>
        </nav>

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
            {items.map((item, idx) => (
              <div key={idx} className="flex gap-2 mb-2">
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
            ))}
            <button
              type="button"
              onClick={addItem}
              className="text-sm text-blue-600 hover:underline"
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
            className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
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
                <ul className="text-sm">
                  {(c.consignment_items as any[]).map((item: any, idx: number) => (
                    <li key={idx} className="text-gray-700">
                      • {item.products.sku} - {item.products.name} × {item.qty_delivered}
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
