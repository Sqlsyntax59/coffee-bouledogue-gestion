'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { compressImage } from '@/lib/imageUtils'
import { thumbUrl } from '@/lib/thumbUrl'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { Kpi, LoadingState, SkeletonBlock } from '@/components/ui/charts'

export default function ProductsPage() {
  const [products, setProducts] = useState<any[]>([])
  const [sku, setSku] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [fileName, setFileName] = useState('')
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

      setMessage('Produit créé avec succès')
      setTimeout(() => setMessage(''), 3000)
      setSku('')
      setName('')
      if (fileRef.current) fileRef.current.value = ''
      setFileName('')
      loadProducts()
    } catch (err: any) {
      setMessage(`Erreur: ${err.message || 'Échec de la création'}`)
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
        setMessage('Miniature mise à jour')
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

      setMessage('Produit supprimé avec succès')
      setTimeout(() => setMessage(''), 3000)
      loadProducts()
    } catch (err: any) {
      setMessage(`Erreur: ${err.message || 'Échec de la suppression'}`)
    }
  }

  const activeCount = products.filter((p) => p.is_active).length
  const withThumb = products.filter((p) => p.thumbnail_path).length
  const isError = message.startsWith('Erreur')
  const isPending = message === 'Upload en cours...'

  return (
    <>
      <PageHeader
        title="Produits"
        description="Le catalogue partagé avec tous les dépôts. Désactivez une référence pour la retirer des saisies sans toucher à l’historique."
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mb-6">
        {loadingData ? (
          Array.from({ length: 3 }).map((_, i) => (
            <SkeletonBlock key={i} className={`h-[148px] rounded-panel ${i === 2 ? 'col-span-2 sm:col-span-1' : ''}`} />
          ))
        ) : (
          <>
            <Kpi label="Références" value={products.length} icon="box" sub="Au catalogue" />
            <Kpi label="Actives" value={activeCount} icon="check" tone="ok" sub={`${products.length - activeCount} désactivée${products.length - activeCount > 1 ? 's' : ''}`} delay={60} />
            <div className="col-span-2 sm:col-span-1">
              <Kpi label="Avec miniature" value={withThumb} icon="image" sub={`${products.length - withThumb} sans image`} delay={120} />
            </div>
          </>
        )}
      </div>

      <Panel className="mb-6 animate-rise delay-1" title="Créer un produit">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto_auto] lg:items-end">
            <div>
              <label htmlFor="product-sku" className="field-label">SKU</label>
              <input
                id="product-sku"
                type="text"
                placeholder="SKU"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                required
                className="field"
              />
            </div>
            <div>
              <label htmlFor="product-name" className="field-label">Nom</label>
              <input
                id="product-name"
                type="text"
                placeholder="Nom"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="field"
              />
            </div>
            <label className="btn btn-secondary cursor-pointer min-h-[2.75rem] min-w-0 focus-within:ring-2 focus-within:ring-amber">
              <Icon name="image" className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[14rem]">{fileName || 'Miniature'}</span>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => setFileName(e.target.files?.[0]?.name || '')}
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary min-h-[2.75rem]"
            >
              {loading ? (
                <>
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />
                  Ajout...
                </>
              ) : (
                <>
                  <Icon name="plus" className="w-4 h-4" />
                  Ajouter
                </>
              )}
            </button>
          </div>
          {message && (
            <div className={`alert ${isError ? 'alert-crit' : isPending ? 'alert-info' : 'alert-ok'}`} role="status">
              <Icon name={isError ? 'alert' : isPending ? 'info' : 'check'} className="w-5 h-5 shrink-0 mt-px" />
              <p>{message}</p>
            </div>
          )}
        </form>
      </Panel>

      <Panel className="animate-rise delay-2" title="Liste des produits" description="Cliquez sur une vignette pour la remplacer.">
        {loadingData && <LoadingState rows={6} />}
        {!loadingData && products.length === 0 && (
          <div className="flex flex-col items-center text-center py-10 gap-3">
            <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
              <Icon name="box" className="w-6 h-6" />
            </span>
            <p className="text-sm text-ink-2">Aucun produit</p>
          </div>
        )}
        {!loadingData && products.length > 0 && (
          <ul className="flex flex-col divide-y divide-metal/15">
            {products.map((p) => (
              <li
                key={p.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => handleThumbnailChange(p.id)}
                  className="group relative w-11 h-11 shrink-0 rounded-ctrl overflow-hidden bg-metal/15 ring-1 ring-metal/25 transition-shadow hover:ring-2 hover:ring-amber/60"
                  title="Changer la miniature"
                  aria-label={`Changer la miniature de ${p.sku}`}
                >
                  {p.thumbnail_path ? (
                    <img
                      src={thumbUrl(p.thumbnail_path)!}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center text-ink-3">
                      <Icon name="image" className="w-5 h-5" />
                    </span>
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-canvas/60 text-amber-ink opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true">
                    <Icon name="edit" className="w-4 h-4" />
                  </span>
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`font-medium break-words ${p.is_active ? 'text-ink' : 'line-through text-ink-3'}`}>{p.name}</span>
                    <span className={`chip ${p.is_active ? 'chip-ok' : 'chip-muted'}`}>{p.is_active ? 'Actif' : 'Inactif'}</span>
                  </div>
                  <div className="text-xs text-ink-3 tabular">{p.sku}</div>
                </div>
                <div className="col-span-2 sm:col-span-1 flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleActive(p.id, p.is_active)}
                    className="btn btn-ghost btn-sm"
                  >
                    {p.is_active ? 'Désactiver' : 'Activer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(p.id, p.sku)}
                    className="btn btn-danger-ghost btn-sm"
                  >
                    <Icon name="trash" className="w-4 h-4" />
                    Supprimer
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
