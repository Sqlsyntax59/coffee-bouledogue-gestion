'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavSupplier from '@/components/NavSupplier'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'
import { compressImage } from '@/lib/imageUtils'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!

function thumbUrl(path: string | null): string | null {
  if (!path) return null
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`
}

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
  const fileRef = useRef<HTMLInputElement>(null)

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

  async function uploadThumbnail(productId: string, file: File): Promise<string | null> {
    try {
      const blob = await compressImage(file)
      const path = `products/${productId}/thumb.jpg`
      const { error } = await supabase.storage
        .from('product-images')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: true })
      if (error) throw error
      // Save path in DB
      await supabase.from('products').update({ thumbnail_path: path }).eq('id', productId)
      return path
    } catch (err: any) {
      console.error('Upload error:', err)
      setMessage(`Erreur upload: ${err.message}`)
      return null
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('products')
        .insert({ sku, name, is_active: true })
        .select('id')
        .single()
      if (error) throw error

      const file = fileRef.current?.files?.[0]
      if (file && data?.id) {
        await uploadThumbnail(data.id, file)
      }

      setMessage('Produit cr\u00e9\u00e9 avec succ\u00e8s')
      setTimeout(() => setMessage(''), 3000)
      setSku('')
      setName('')
      if (fileRef.current) fileRef.current.value = ''
      loadProducts()
    } catch (err: any) {
      setMessage(`Erreur: ${err.message || '\u00c9chec de la cr\u00e9ation'}`)
    } finally {
      setLoading(false)
    }
  }

  async function handleThumbnailChange(productId: string) {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      setMessage('Upload en cours...')
      const path = await uploadThumbnail(productId, file)
      if (path) {
        setMessage('Miniature mise \u00e0 jour')
        setTimeout(() => setMessage(''), 3000)
        loadProducts()
      }
    }
    input.click()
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
    if (!confirm(`Voulez-vous vraiment supprimer le produit "${sku}" ?\n\nCette action est irr\u00e9versible et sera refus\u00e9e si du stock existe.`)) {
      return
    }

    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) {
        setMessage('Erreur: Session expir\u00e9e')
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
        setMessage(`Erreur: ${result.error || '\u00c9chec de la suppression'}`)
        return
      }

      setMessage('Produit supprim\u00e9 avec succ\u00e8s')
      setTimeout(() => setMessage(''), 3000)
      loadProducts()
    } catch (err: any) {
      setMessage(`Erreur: ${err.message || '\u00c9chec de la suppression'}`)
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
          <h1 className="text-2xl font-bold">Produits</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            D\u00e9connexion
          </button>
        </div>

        <NavSupplier />

        <form onSubmit={handleCreate} className="mb-6 space-y-2">
          <h2 className="font-semibold">Cr\u00e9er un produit</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="SKU"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              required
              className="border px-3 py-2 rounded flex-1 min-w-[120px]"
            />
            <input
              type="text"
              placeholder="Nom"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="border px-3 py-2 rounded flex-1 min-w-[120px]"
            />
            <label className="flex items-center gap-1 text-sm text-gray-500 cursor-pointer border px-3 py-2 rounded hover:bg-gray-50">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
              Miniature
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
              />
            </label>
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
            <p className={`text-sm ${message.startsWith('Erreur') ? 'text-red-600' : 'text-green-600'}`}>
              {message}
            </p>
          )}
        </form>

        <div>
          <h2 className="font-semibold mb-2">Liste des produits</h2>
          {products.length === 0 && <p className="text-sm text-gray-600">Aucun produit</p>}
          <ul className="space-y-2">
            {products.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b pb-2">
                <button
                  onClick={() => handleThumbnailChange(p.id)}
                  className="flex-shrink-0 w-10 h-10 rounded bg-gray-100 overflow-hidden border hover:ring-2 hover:ring-violet-400 transition-all"
                  title="Changer la miniature"
                >
                  {p.thumbnail_path ? (
                    <img
                      src={thumbUrl(p.thumbnail_path)!}
                      alt={p.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 m-auto text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                  )}
                </button>
                <span className={`flex-1 ${p.is_active ? '' : 'line-through text-gray-400'}`}>
                  {p.sku} - {p.name}
                </span>
                <div className="flex gap-3">
                  <button
                    onClick={() => toggleActive(p.id, p.is_active)}
                    className="text-sm text-violet-400 hover:underline"
                  >
                    {p.is_active ? 'D\u00e9sactiver' : 'Activer'}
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
