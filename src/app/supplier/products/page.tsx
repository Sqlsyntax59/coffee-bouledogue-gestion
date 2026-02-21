'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavSupplier from '@/components/NavSupplier'
import HelpBubble from '@/components/HelpBubble'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

export default function ProductsPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <ProductsContent />
    </AuthGuard>
  )
}

function ProductsContent() {
  const router = useRouter()
  const [products, setProducts] = useState<any[]>([])
  const [sku, setSku] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    loadProducts()
  }, [])

  async function loadProducts() {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('sku')
      if (error) throw error
      setProducts(data || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingData(false)
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    setLoading(true)
    try {
      const { error } = await supabase
        .from('products')
        .insert({ sku, name, is_active: true })
      if (error) throw error
      setMessage('✓ Produit créé avec succès')
      setTimeout(() => setMessage(''), 3000)
      setSku('')
      setName('')
      loadProducts()
    } catch (err: any) {
      setMessage(`Erreur: ${err.message || 'Échec de la création'}`)
    } finally {
      setLoading(false)
    }
  }

  async function toggleActive(id: string, currentActive: boolean) {
    const { error } = await supabase
      .from('products')
      .update({ is_active: !currentActive })
      .eq('id', id)
    if (error) console.error(error)
    else loadProducts()
  }

  async function handleDelete(id: string, sku: string) {
    if (!confirm(`Voulez-vous vraiment supprimer le produit "${sku}" ?\n\nCette action est irréversible et sera refusée si du stock existe.`)) {
      return
    }

    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) {
        setMessage('Erreur: Session expirée')
        return
      }

      const response = await fetch('/api/admin/delete-product', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ id })
      })

      const result = await response.json()

      if (!response.ok) {
        setMessage(`Erreur: ${result.error || 'Échec de la suppression'}`)
        return
      }

      setMessage('✓ Produit supprimé avec succès')
      setTimeout(() => setMessage(''), 3000)
      loadProducts()
    } catch (err: any) {
      setMessage(`Erreur: ${err.message || 'Échec de la suppression'}`)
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
      <div className="max-w-4xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center">
            <h1 className="text-2xl font-bold">Produits</h1>
            <HelpBubble text="Gérez le catalogue (SKU + nom). Désactivez un produit sans affecter l'historique. Suppression impossible si des mouvements existent." />
          </div>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavSupplier />

        <form onSubmit={handleCreate} className="mb-6 space-y-2">
          <h2 className="font-semibold">Créer un produit</h2>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="SKU"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              required
              className="border px-3 py-2 rounded flex-1"
            />
            <input
              type="text"
              placeholder="Nom"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="border px-3 py-2 rounded flex-1"
            />
            <button
              type="submit"
              disabled={loading}
              className="bg-violet-600 text-white px-4 py-2 rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
            >
              {loading ? (
                <>
                  <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                  Ajout...
                </>
              ) : (
                'Ajouter'
              )}
            </button>
          </div>
          {message && (
            <p className={`text-sm ${message.startsWith('✓') ? 'text-green-600' : 'text-red-600'}`}>
              {message}
            </p>
          )}
        </form>

        <div>
          <h2 className="font-semibold mb-2">Liste des produits</h2>
          {products.length === 0 && <p className="text-sm text-gray-600">Aucun produit</p>}
          <ul className="space-y-2">
            {products.map((p) => (
              <li key={p.id} className="flex justify-between items-center border-b pb-2">
                <span className={p.is_active ? '' : 'line-through text-gray-400'}>
                  {p.sku} - {p.name}
                </span>
                <div className="flex gap-3">
                  <button
                    onClick={() => toggleActive(p.id, p.is_active)}
                    className="text-sm text-violet-400 hover:underline"
                  >
                    {p.is_active ? 'Désactiver' : 'Activer'}
                  </button>
                  <button
                    onClick={() => handleDelete(p.id, p.sku)}
                    className="text-sm text-red-600 hover:underline"
                  >
                    Supprimer
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
