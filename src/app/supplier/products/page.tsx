'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { compressImage } from '@/lib/imageUtils'
import { thumbUrl } from '@/lib/thumbUrl'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { Kpi, LoadingState, SkeletonBlock } from '@/components/ui/charts'
import { formatEUR, parsePrice } from '@/lib/money'

export default function ProductsPage() {
  const [products, setProducts] = useState<any[]>([])
  const [sku, setSku] = useState('')
  const [name, setName] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [fileName, setFileName] = useState('')
  const [prices, setPrices] = useState<Map<string, number>>(new Map())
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
      await loadPrices()
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingData(false)
    }
  }

  // Default HT prices (supplier-only table, protected by RLS)
  async function loadPrices() {
    const { data, error } = await supabase.from('product_prices').select('product_id, default_price_ht')
    if (error) {
      console.error(error)
      return
    }
    setPrices(new Map((data || []).map((r) => [r.product_id, Number(r.default_price_ht)])))
  }

  /** Save (or clear, when null) the default price of a product. Returns an error message or null. */
  async function saveDefaultPrice(productId: string, value: number | null): Promise<string | null> {
    const { error } =
      value === null
        ? await supabase.from('product_prices').delete().eq('product_id', productId)
        : await supabase.from('product_prices').upsert({ product_id: productId, default_price_ht: value, updated_at: new Date().toISOString() })
    if (error) return error.message
    setPrices((prev) => {
      const next = new Map(prev)
      if (value === null) next.delete(productId)
      else next.set(productId, value)
      return next
    })
    return null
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
    // Optional default price: validated before anything is created
    const priceValue = parsePrice(newPrice)
    if (newPrice.trim() !== '' && priceValue === null) {
      setMessage('Erreur: Prix HT invalide (exemple : 12,50)')
      return
    }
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

      if (priceValue !== null && data?.id) {
        const priceError = await saveDefaultPrice(data.id, priceValue)
        if (priceError) {
          setMessage(`Erreur: Produit créé, mais le prix n'a pas été enregistré (${priceError})`)
          setSku('')
          setName('')
          setNewPrice('')
          if (fileRef.current) fileRef.current.value = ''
          setFileName('')
          loadProducts()
          return
        }
      }

      setMessage('Produit créé avec succès')
      setTimeout(() => setMessage(''), 3000)
      setSku('')
      setName('')
      setNewPrice('')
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
  const withPrice = products.filter((p) => prices.has(p.id)).length
  const isError = message.startsWith('Erreur')
  const isPending = message === 'Upload en cours...'

  return (
    <>
      <PageHeader
        title="Produits"
        description="Le catalogue partagé avec tous les dépôts. Désactivez une référence pour la retirer des saisies sans toucher à l’historique."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        {loadingData ? (
          Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-[104px] sm:h-[148px] rounded-card sm:rounded-panel" />
          ))
        ) : (
          <>
            <Kpi label="Références" value={products.length} icon="box" sub="Au catalogue" />
            <Kpi label="Actives" value={activeCount} icon="check" tone="ok" sub={`${products.length - activeCount} désactivée${products.length - activeCount > 1 ? 's' : ''}`} delay={60} />
            <Kpi label="Avec miniature" value={withThumb} icon="image" sub={`${products.length - withThumb} sans image`} delay={120} />
            <Kpi
              label="Avec prix"
              value={withPrice}
              icon="file"
              tone={products.length > 0 && withPrice < products.length ? 'crit' : 'default'}
              sub={
                products.length - withPrice > 0
                  ? `${products.length - withPrice} sans prix par défaut`
                  : 'Toutes les références ont un prix HT'
              }
              delay={180}
            />
          </>
        )}
      </div>

      <Panel className="mb-6 animate-rise delay-1" title="Créer un produit">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_9.5rem_auto_auto] lg:items-end">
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
            <div>
              <label htmlFor="product-price" className="field-label">Prix HT par défaut</label>
              <div className="relative">
                <input
                  id="product-price"
                  type="text"
                  inputMode="decimal"
                  placeholder="Optionnel"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  aria-describedby="product-price-hint"
                  className="field tabular pr-8"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" aria-hidden="true">€</span>
              </div>
              <span id="product-price-hint" className="sr-only">Prix de cession hors taxes, appliqué à tous les dépôts sauf exception</span>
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
          <>
          <div
            aria-hidden="true"
            className="hidden sm:grid sm:grid-cols-[2.75rem_minmax(0,1fr)_10.5rem_auto] gap-x-3 pb-2 mb-1 border-b border-metal/25 text-xs font-medium text-ink-3"
          >
            <span />
            <span>Produit</span>
            <span>Prix HT par défaut</span>
            <span className="min-w-[13rem]" />
          </div>
          <ul className="flex flex-col divide-y divide-metal/15">
            {products.map((p) => (
              <li
                key={p.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[2.75rem_minmax(0,1fr)_10.5rem_auto] items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0"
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
                <div className="col-span-2 sm:col-span-1">
                  <PriceField
                    productId={p.id}
                    sku={p.sku}
                    value={prices.get(p.id) ?? null}
                    onSave={(v) => saveDefaultPrice(p.id, v)}
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 flex justify-end gap-1.5 sm:min-w-[13rem]">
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
          </>
        )}
      </Panel>
    </>
  )
}

/**
 * Inline editor of a product's default HT price: saved on blur or Enter,
 * emptied = no default price, invalid input = inline error and nothing saved.
 */
function PriceField({
  productId,
  sku,
  value,
  onSave,
}: {
  productId: string
  sku: string
  value: number | null
  onSave: (value: number | null) => Promise<string | null>
}) {
  const toText = (v: number | null) => (v === null ? '' : v.toFixed(2).replace('.', ','))
  const [text, setText] = useState(toText(value))
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState('')
  const inputId = `price-${productId}`

  // Follow external updates (e.g. reload) when the field is not being edited
  useEffect(() => {
    if (status !== 'saving') setText(toText(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  async function commit() {
    const trimmed = text.trim()
    const parsed = parsePrice(trimmed)
    if (trimmed !== '' && parsed === null) {
      setStatus('error')
      setError('Prix invalide (exemple : 12,50)')
      return
    }
    if (parsed === value) {
      setStatus('idle')
      setError('')
      setText(toText(value))
      return
    }
    setStatus('saving')
    setError('')
    const err = await onSave(parsed)
    if (err) {
      setStatus('error')
      setError(`Échec de l'enregistrement : ${err}`)
      return
    }
    setText(toText(parsed))
    setStatus('saved')
    setTimeout(() => setStatus((s) => (s === 'saved' ? 'idle' : s)), 2000)
  }

  return (
    <div>
      <label htmlFor={inputId} className="sm:sr-only text-xs font-medium text-ink-3 mb-1 block">
        Prix HT par défaut
      </label>
      <div className="relative">
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          value={text}
          placeholder="Sans prix"
          onChange={(e) => {
            setText(e.target.value)
            if (status === 'error') setStatus('idle')
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              ;(e.target as HTMLInputElement).blur()
            }
          }}
          aria-invalid={status === 'error'}
          aria-describedby={`${inputId}-status`}
          aria-label={`Prix HT par défaut de ${sku}`}
          className={`field tabular !min-h-11 pr-14 ${status === 'error' ? '!border-crit' : ''} ${value === null && status !== 'error' ? 'placeholder:text-crit-ink/80' : ''}`}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-sm" aria-hidden="true">
          {status === 'saving' && <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber border-r-transparent" />}
          {status === 'saved' && <Icon name="check" className="w-4 h-4 text-amber-ink" />}
          <span className="text-ink-3">€</span>
        </span>
      </div>
      <p id={`${inputId}-status`} role="status" className="min-h-0 text-xs">
        {status === 'saved' && <span className="text-amber-ink">Enregistré{value !== null ? ` : ${formatEUR(value)} HT` : ' : sans prix'}</span>}
        {status === 'error' && <span className="text-crit-ink">{error}</span>}
      </p>
    </div>
  )
}
