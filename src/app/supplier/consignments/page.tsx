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
  const [retailerId, setRetailerId] = useState('')
  const [deliveredAt, setDeliveredAt] = useState('')
  const [note, setNote] = useState('')
  const [items, setItems] = useState<{ product_id: string; qty: number }[]>([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const { data: r } = await supabase.from('retailers').select('*').order('name')
        setRetailers(r || [])
        const { data: p } = await supabase.from('products').select('*').eq('is_active', true).order('sku')
        setProducts(p || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    load()
  }, [])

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

      setMessage('✓ Livraison créée avec succès')
      setTimeout(() => setMessage(''), 3000)
      setRetailerId('')
      setDeliveredAt('')
      setNote('')
      setItems([])
    } catch (err: any) {
      console.error(err)
      setMessage(`Erreur: ${err.message || 'Échec de la création'}`)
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
      <div className="max-w-4xl mx-auto bg-white p-6 rounded shadow">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Livraisons</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <nav className="flex gap-4 mb-6 text-sm">
          <Link href="/supplier" className="text-blue-600 hover:underline">Dashboard</Link>
          <Link href="/supplier/products" className="text-blue-600 hover:underline">Produits</Link>
          <Link href="/supplier/consignments" className="text-blue-600 font-semibold">Livraisons</Link>
          <Link href="/supplier/export" className="text-blue-600 hover:underline">Export CSV</Link>
        </nav>

        <form onSubmit={handleSubmit} className="space-y-4">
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
              'Créer la livraison'
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
