'use client'

import { useState, useEffect, FormEvent } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { thumbUrl } from '@/lib/thumbUrl'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { LoadingState, SkeletonBlock, fmt } from '@/components/ui/charts'

const STATUS_CHIP: Record<string, string> = {
  DRAFT: 'chip-amber',
  POSTED: 'chip-ok',
  CANCELLED: 'chip-muted',
}

export default function ConsignmentsPage() {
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

  const header = (
    <PageHeader
      title="Livraisons"
      description="Créez une livraison en brouillon, puis postez-la pour créditer le stock du dépôt. Une annulation passe une écriture inverse dans le ledger."
    />
  )

  if (loadingData) {
    return (
      <>
        {header}
        <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
          <SkeletonBlock className="h-[420px] rounded-panel" />
          <div className="glass p-5 sm:p-6">
            <LoadingState rows={5} />
          </div>
        </div>
      </>
    )
  }

  const success = message.startsWith('✓')
  const pageCounts = consignments.reduce<Record<string, number>>((acc, c) => {
    acc[c.status] = (acc[c.status] || 0) + 1
    return acc
  }, {})

  return (
    <>
      {header}

      {/* Feedback: one message for create / post / cancel, kept in view */}
      {message && (
        <div className="fixed z-40 top-20 lg:top-6 left-1/2 -translate-x-1/2 w-[min(560px,calc(100vw-2rem))]">
          <div
            role={success ? 'status' : 'alert'}
            className={`alert ${success ? 'alert-ok' : 'alert-crit'} backdrop-blur-xl shadow-[0_18px_40px_-18px_rgb(var(--shadow)/0.8)]`}
          >
            <Icon name={success ? 'check' : 'alert'} className="w-5 h-5 shrink-0 mt-px" />
            <p className="flex-1 font-medium">{message}</p>
            <button
              type="button"
              onClick={() => setMessage('')}
              className="shrink-0 -m-1 p-1 rounded-md opacity-70 hover:opacity-100"
              aria-label="Masquer le message"
            >
              <Icon name="close" className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
        {/* Form Create */}
        <Panel
          className="animate-rise delay-1"
          title="Nouvelle Livraison"
          description="Le stock du dépôt n’est crédité qu’au moment où la livraison est postée."
        >
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <div className="sm:col-span-2 xl:col-span-1 2xl:col-span-2">
                <label htmlFor="consignment-retailer" className="field-label">Retailer</label>
                <select
                  id="consignment-retailer"
                  value={retailerId}
                  onChange={(e) => setRetailerId(e.target.value)}
                  required
                  className="field"
                >
                  <option value="">-- Sélectionner --</option>
                  {retailers.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="consignment-date" className="field-label">Date de livraison</label>
                <input
                  id="consignment-date"
                  type="date"
                  value={deliveredAt}
                  onChange={(e) => setDeliveredAt(e.target.value)}
                  required
                  className="field"
                />
              </div>

              <div>
                <label htmlFor="consignment-note" className="field-label">Note (optionnel)</label>
                <input
                  id="consignment-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="field"
                />
              </div>
            </div>

            <div className="hairline" />

            <div>
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <h3 className="text-[15px] font-semibold text-ink">Produits livrés</h3>
                {items.length > 0 && (
                  <span className="text-xs text-ink-3 tabular">
                    {items.length} ligne{items.length > 1 ? 's' : ''} · {fmt(items.reduce((s, it) => s + (it.qty || 0), 0))} unités
                  </span>
                )}
              </div>

              {items.length === 0 && (
                <p className="well px-4 py-5 mb-3 text-sm text-ink-3 text-center">
                  Aucun produit pour l’instant. Ajoutez au moins une ligne.
                </p>
              )}

              <div className="flex flex-col gap-2 mb-3">
                {items.map((item, idx) => {
                  const selectedProduct = products.find((p) => p.id === item.product_id)
                  return (
                    <div key={idx} className="well flex gap-2 items-center p-2 animate-rise">
                      <div className="w-10 h-10 shrink-0 rounded-ctrl overflow-hidden bg-metal/15 ring-1 ring-metal/25">
                        {selectedProduct?.thumbnail_path ? (
                          <img src={thumbUrl(selectedProduct.thumbnail_path)!} alt={selectedProduct.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-ink-3">
                            <Icon name="image" className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <select
                        value={item.product_id}
                        onChange={(e) => updateItem(idx, 'product_id', e.target.value)}
                        required
                        aria-label={`Produit, ligne ${idx + 1}`}
                        className="field min-w-0 flex-1 text-sm"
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
                        aria-label={`Quantité, ligne ${idx + 1}`}
                        className="field w-20 sm:w-24 shrink-0 text-sm tabular text-right"
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="btn btn-ghost btn-sm shrink-0 px-2 text-crit-ink hover:text-crit-ink"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                        <span className="sr-only sm:not-sr-only">Supprimer</span>
                      </button>
                    </div>
                  )
                })}
              </div>

              <button type="button" onClick={addItem} className="btn btn-secondary btn-sm">
                + Ajouter un produit
              </button>
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary w-full min-h-[2.875rem]">
              {loading ? (
                <>
                  <span className="inline-block w-4 h-4 rounded-full border-2 border-amber-on/30 border-t-amber-on animate-spin" aria-hidden="true" />
                  Création...
                </>
              ) : (
                'Créer la livraison (DRAFT)'
              )}
            </button>
          </form>
        </Panel>

        {/* List Consignments */}
        <Panel
          className="animate-rise delay-2"
          title="Livraisons récentes"
          description={
            consignments.length > 0 ? (
              <span className="inline-flex flex-wrap items-center gap-1.5 mt-1">
                <span>Sur cette page :</span>
                {(['DRAFT', 'POSTED', 'CANCELLED'] as const)
                  .filter((s) => pageCounts[s])
                  .map((s) => (
                    <span key={s} className={`chip ${STATUS_CHIP[s]}`}>
                      {pageCounts[s]} {s === 'DRAFT' ? 'brouillon' : s === 'POSTED' ? 'postée' : 'annulée'}
                      {pageCounts[s] > 1 ? 's' : ''}
                    </span>
                  ))}
              </span>
            ) : undefined
          }
          actions={
            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-3 tabular mr-1">Page {cPage + 1}</span>
              <button
                type="button"
                onClick={() => setCPage((p) => Math.max(0, p - 1))}
                disabled={cPage === 0}
                className="btn btn-secondary btn-sm"
              >
                <Icon name="arrowLeft" className="w-4 h-4" />
                <span className="hidden sm:inline">Précédent</span>
                <span className="sr-only sm:hidden">Précédent</span>
              </button>
              <button
                type="button"
                onClick={() => setCPage((p) => p + 1)}
                disabled={consignments.length < PAGE_SIZE}
                className="btn btn-secondary btn-sm"
              >
                <span className="hidden sm:inline">Suivant</span>
                <span className="sr-only sm:hidden">Suivant</span>
                <Icon name="arrowRight" className="w-4 h-4" />
              </button>
            </div>
          }
        >
          {consignments.length === 0 && (
            <div className="flex flex-col items-center text-center py-10 gap-3">
              <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
                <Icon name="truck" className="w-6 h-6" />
              </span>
              <p className="text-sm text-ink-2">Aucune livraison</p>
              <p className="text-sm text-ink-3 max-w-[40ch]">Créez une première livraison avec le formulaire.</p>
            </div>
          )}

          <ul className="flex flex-col gap-3">
            {consignments.map((c) => {
              const lines = c.consignment_items as any[]
              const totalQty = lines.reduce((s: number, it: any) => s + (it.qty_delivered || 0), 0)
              return (
                <li
                  key={c.id}
                  className={`well p-4 sm:p-5 transition-opacity ${c.status === 'CANCELLED' ? 'opacity-80' : ''}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{(c.retailers as any)?.name}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-2">
                        <Icon name="calendar" className="w-4 h-4 text-ink-3" />
                        Livraison: {new Date(c.delivered_at).toLocaleDateString('fr-FR')}
                      </p>
                      {c.note && <p className="mt-1 text-sm text-ink-3">Note: {c.note}</p>}
                    </div>
                    <div className="text-right">
                      <span className={`chip ${STATUS_CHIP[c.status] ?? 'chip-muted'}`}>{c.status}</span>
                      {c.status === 'POSTED' && c.posted_at && (
                        <p className="text-xs text-ink-3 mt-1.5 tabular">
                          Posté: {new Date(c.posted_at).toLocaleString('fr-FR')}
                        </p>
                      )}
                      {c.status === 'CANCELLED' && c.cancelled_at && (
                        <p className="text-xs text-ink-3 mt-1.5 tabular">
                          Annulé: {new Date(c.cancelled_at).toLocaleString('fr-FR')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mb-3">
                    <p className="flex items-baseline justify-between gap-2 text-xs text-ink-3 mb-2">
                      <span>Produits:</span>
                      <span className="tabular">{fmt(totalQty)} unités</span>
                    </p>
                    <ul className="flex flex-col divide-y divide-metal/15 text-sm">
                      {lines.map((item: any, idx: number) => (
                        <li key={idx} className="flex items-center gap-2.5 py-1.5 text-ink-2">
                          <div className="w-7 h-7 shrink-0 rounded-md overflow-hidden bg-metal/15 ring-1 ring-metal/25">
                            {item.products.thumbnail_path ? (
                              <img src={thumbUrl(item.products.thumbnail_path)!} alt={item.products.name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-ink-3">
                                <Icon name="image" className="w-3.5 h-3.5" />
                              </div>
                            )}
                          </div>
                          <span className="min-w-0 flex-1 truncate">
                            <span className="text-ink-3 tabular">{item.products.sku}</span> - {item.products.name}
                          </span>
                          <span className="type-numeral shrink-0 text-ink">× {item.qty_delivered}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {c.cancel_reason && (
                    <div className="mb-3 rounded-ctrl border border-crit/30 bg-crit/10 px-3 py-2 text-sm text-crit-ink">
                      <strong className="font-semibold">Raison annulation:</strong> {c.cancel_reason}
                    </div>
                  )}

                  {(c.status === 'DRAFT' || c.status === 'POSTED') && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {c.status === 'DRAFT' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePost(c.id)}
                            disabled={actionLoading === c.id}
                            className="btn btn-primary btn-sm"
                          >
                            {actionLoading === c.id ? (
                              <>
                                <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-amber-on/30 border-t-amber-on animate-spin" aria-hidden="true" />
                                Posting...
                              </>
                            ) : (
                              <>
                                <Icon name="check" className="w-4 h-4" />
                                Poster (valider le stock)
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancel(c.id)}
                            disabled={actionLoading === c.id}
                            className="btn btn-danger-ghost btn-sm"
                          >
                            <Icon name="close" className="w-4 h-4" />
                            Annuler
                          </button>
                        </>
                      )}
                      {c.status === 'POSTED' && (
                        <button
                          type="button"
                          onClick={() => handleCancel(c.id)}
                          disabled={actionLoading === c.id}
                          className="btn btn-danger-ghost btn-sm"
                        >
                          <Icon name="arrowLeft" className="w-4 h-4" />
                          Annuler (reversal)
                        </button>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Panel>
      </div>
    </>
  )
}
