'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { fetchMyProfile } from '@/lib/auth'
import { enqueue } from '@/lib/offlineQueue'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import OfflineBanner from '@/components/OfflineBanner'
import { thumbUrl } from '@/lib/thumbUrl'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { LoadingState, SkeletonBlock, fmt } from '@/components/ui/charts'

export default function AdjustmentsContent() {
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
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [history, setHistory] = useState<any[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [requests, setRequests] = useState<any[]>([])

  const { isOnline, pendingCount, syncing, refreshCount } = useOfflineSync(() => {
    if (retailerId) { loadStock(retailerId); loadHistory(retailerId); loadRequests(retailerId) }
  })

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
          await loadRequests(profile.retailer_id)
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

  async function loadRequests(_rid: string) {
    try {
      const { data } = await supabase.rpc('my_adjustment_requests')
      setRequests(data || [])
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
      // Si offline : enqueue localement
      if (!navigator.onLine) {
        await enqueue({
          type: 'adjustment',
          payload: {
            p_retailer_id: retailerId,
            p_product_id: productId,
            p_qty_delta: qtyDelta,
            p_reason: reason,
          },
        })
        setMessage('ℹ️ Pas de connexion — ajustement sauvegardé localement')
        setLoading(false)
        await refreshCount()
        return
      }

      const { error } = await supabase.rpc('create_adjustment', {
        p_retailer_id: retailerId,
        p_product_id: productId,
        p_qty_delta: qtyDelta,
        p_reason: reason,
      })

      if (error) throw error

      if (qtyDelta > 0) {
        setMessage('En attente de validation fournisseur — votre demande a été transmise.')
      } else {
        setMessage('✓ Ajustement enregistré avec succès')
      }
      setTimeout(() => setMessage(''), 3000)
      setProductId('')
      setQtyDelta(0)
      setReason('')
      // Reload stock + history + requests
      await loadStock(retailerId)
      await loadHistory(retailerId)
      await loadRequests(retailerId)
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

  async function handleCancelRequest(requestId: string) {
    if (!retailerId) return
    try {
      const { error } = await supabase.rpc('cancel_adjustment_request', { p_request_id: requestId })
      if (error) throw error
      await loadRequests(retailerId)
    } catch (err) {
      console.error(err)
    }
  }

  // Keyboard support for the product popover (display only, same selection logic)
  function onDropdownKeyDown(e: React.KeyboardEvent) {
    if (!dropdownOpen) return
    if (e.key === 'Escape') {
      e.preventDefault()
      setDropdownOpen(false)
      triggerRef.current?.focus()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const options = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    if (options.length === 0) return
    e.preventDefault()
    const i = options.indexOf(document.activeElement as HTMLButtonElement)
    const next = e.key === 'ArrowDown' ? (i + 1) % options.length : (i - 1 + options.length) % options.length
    options[i === -1 ? 0 : next].focus()
  }

  const header = (
    <PageHeader
      title="Ajustements (Casse/Perte)"
      description="Corrigez votre stock en cas de casse, de perte ou d’écart d’inventaire. Négatif = perte, positif = ajout ; la raison est obligatoire."
    />
  )

  if (loadingData) {
    return (
      <>
        {header}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
          <SkeletonBlock className="h-[420px] rounded-panel" />
          <SkeletonBlock className="h-[320px] rounded-panel" />
        </div>
        <span className="sr-only" role="status">Chargement…</span>
      </>
    )
  }

  const selected = stocks.find((s) => s.product_id === productId)
  const after = selected ? selected.qty_on_hand + qtyDelta : null
  const isOk = message.startsWith('✓')
  const isInfo = message.startsWith('En attente') || message.startsWith('ℹ️')
  const alertClass = isOk ? 'alert-ok' : isInfo ? 'alert-info' : 'alert-crit'
  const alertRole = isOk || isInfo ? 'status' : 'alert'
  const alertIcon = isOk ? 'check' : isInfo ? 'info' : 'alert'
  const losses = history.reduce((s, h) => s + (h.qty_delta < 0 ? -h.qty_delta : 0), 0)
  const additions = history.reduce((s, h) => s + (h.qty_delta > 0 ? h.qty_delta : 0), 0)

  const pendingRequests = requests.filter((r) => r.status === 'PENDING')

  return (
    <>
      {header}
      <OfflineBanner isOnline={isOnline} pendingCount={pendingCount} syncing={syncing} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start">
        {/* Left column: form + pending requests */}
        <div className="flex flex-col gap-4">
          {/* z-20: the product popover must float above the history panel */}
          <Panel className="z-20 animate-rise delay-1" title="Nouvel ajustement" description="Perte/casse : applique immédiatement. Ajout de stock : soumis au fournisseur pour validation.">
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div ref={dropdownRef} className="relative" onKeyDown={onDropdownKeyDown}>
              <span id="adj-product-label" className="field-label">Produit</span>
              <button
                ref={triggerRef}
                type="button"
                onClick={() => setDropdownOpen(!dropdownOpen)}
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                aria-labelledby="adj-product-label adj-product-value"
                className={`field flex items-center gap-3 text-left min-h-[3rem] ${dropdownOpen ? 'border-amber/90' : ''}`}
              >
                <span id="adj-product-value" className="flex min-w-0 flex-1 items-center gap-3">
                  {productId ? (() => {
                    const sel = stocks.find((s) => s.product_id === productId)
                    if (!sel) return <span className="text-ink-3">-- Sélectionner --</span>
                    return (
                      <>
                        <Thumb path={sel.thumbnail_path} name={sel.name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">{sel.name}</span>
                          <span className="block text-xs text-ink-3 tabular">{sel.sku} · stock {fmt(sel.qty_on_hand)}</span>
                        </span>
                      </>
                    )
                  })() : <span className="text-ink-3">-- Sélectionner --</span>}
                </span>
                <Icon
                  name="chevronDown"
                  className={`w-4 h-4 shrink-0 text-amber-ink transition-transform duration-300 ${dropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {dropdownOpen && (
                <div
                  ref={listRef}
                  className="absolute z-10 left-0 right-0 mt-2 glass backdrop-blur-xl rounded-card max-h-72 overflow-y-auto p-1.5 animate-dialog-in"
                >
                  {stocks.length === 0 && <p className="px-3 py-4 text-sm text-ink-3">Aucun produit en stock</p>}
                  {stocks.map((s) => {
                    const active = productId === s.product_id
                    return (
                      <button
                        key={s.product_id}
                        type="button"
                        onClick={() => { setProductId(s.product_id); setDropdownOpen(false) }}
                        aria-pressed={active}
                        className={`w-full min-h-[3rem] text-left px-2.5 py-2 rounded-ctrl flex items-center gap-3 transition-colors focus-visible:outline-offset-0 ${
                          active ? 'bg-amber/10 ring-1 ring-inset ring-amber/30' : 'hover:bg-metal/10'
                        }`}
                      >
                        <Thumb path={s.thumbnail_path} name={s.name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                          <span className="block text-xs text-ink-3 tabular">{s.sku}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block type-numeral text-sm text-ink">{fmt(s.qty_on_hand)}</span>
                          <span className="block text-[11px] text-ink-3">en stock</span>
                        </span>
                        {active && <Icon name="check" className="w-4 h-4 shrink-0 text-amber-ink" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="adj-qty" className="field-label">
                Ajustement (positif = ajout, négatif = perte)
              </label>
              <div className="flex items-stretch gap-2">
                <button
                  type="button"
                  onClick={() => setQtyDelta(qtyDelta - 1)}
                  className="btn btn-secondary w-12 h-12 px-0 shrink-0 text-lg"
                  aria-label="Retirer une unité"
                >
                  −
                </button>
                <input
                  id="adj-qty"
                  type="number"
                  value={qtyDelta || ''}
                  onChange={(e) => setQtyDelta(parseInt(e.target.value) || 0)}
                  required
                  placeholder="Ex: -2 pour casse de 2 unités"
                  className="field h-12 flex-1 min-w-0 text-center type-numeral text-lg placeholder:text-sm placeholder:font-normal"
                />
                <button
                  type="button"
                  onClick={() => setQtyDelta(qtyDelta + 1)}
                  className="btn btn-secondary w-12 h-12 px-0 shrink-0 text-lg"
                  aria-label="Ajouter une unité"
                >
                  +
                </button>
              </div>
              {selected && qtyDelta !== 0 && after !== null && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-3" aria-live="polite">
                  <span className={`chip ${qtyDelta < 0 ? 'chip-crit' : 'chip-ok'}`}>{qtyDelta < 0 ? 'Perte' : 'Ajout'}</span>
                  {after < 0 ? (
                    <span className="font-medium text-crit-ink">Le stock deviendrait négatif ({fmt(after)})</span>
                  ) : (
                    <span>
                      Stock après ajustement : <span className="type-numeral text-ink">{fmt(after)}</span>
                    </span>
                  )}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="adj-reason" className="field-label">Raison</label>
              <input
                id="adj-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                placeholder="Ex: Casse lors du transport"
                className="field"
              />
            </div>

              {message && (
                <div className={`alert ${alertClass}`} role={alertRole}>
                  <Icon name={alertIcon} className="w-5 h-5 shrink-0 mt-px" />
                  <p className="min-w-0">{message.replace(/^✓\s*/, '')}</p>
                </div>
              )}

            <button type="submit" disabled={loading} className="btn btn-primary w-full h-12 text-[15px]">
              {loading ? (
                <>
                  <span className="inline-block w-4 h-4 rounded-full border-2 border-amber-on/30 border-t-amber-on animate-spin" aria-hidden="true" />
                  Enregistrement...
                </>
              ) : (
                <>
                  <Icon name="check" className="w-4 h-4" />
                  Enregistrer l&apos;ajustement
                </>
              )}
            </button>
          </form>
          </Panel>

          {/* Demandes en cours (PENDING uniquement) */}
          {pendingRequests.length > 0 && (
            <Panel
              className="animate-rise delay-2"
              title="Demandes en cours"
              description="Ajouts de stock en attente de validation fournisseur."
            >
              <ul className="flex flex-col gap-2">
                {pendingRequests.map((req) => {
                  const product = stocks.find((s) => s.product_id === req.product_id)
                  const productName = product?.name || req.product_id
                  return (
                    <li key={req.id} className="well flex items-start gap-3 p-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="truncate text-sm font-medium text-ink">{productName}</span>
                          <span className="chip chip-ok shrink-0">+{fmt(req.qty_delta)}</span>
                          <span className="chip chip-warn shrink-0">En attente</span>
                        </div>
                        <div className="mt-0.5 text-xs text-ink-3">
                          {new Date(req.requested_at).toLocaleString('fr-FR')}
                        </div>
                        {req.reason && (
                          <div className="mt-1 text-xs text-ink-2 break-words">{req.reason}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCancelRequest(req.id)}
                        className="btn btn-danger btn-sm shrink-0"
                      >
                        Annuler
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Panel>
          )}
        </div>

        {/* Historique ajustements */}
        <Panel
          className="animate-rise delay-3"
          title="Historique des ajustements"
          description="Vos 20 derniers ajustements."
          actions={
            history.length > 0 ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="chip chip-crit">−{fmt(losses)} perdues</span>
                <span className="chip chip-ok">+{fmt(additions)} ajoutées</span>
              </div>
            ) : undefined
          }
        >
          {historyLoading && <LoadingState rows={4} />}
          {!historyLoading && history.length === 0 && (
            <div className="flex flex-col items-center text-center py-10 gap-3">
              <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
                <Icon name="adjust" className="w-6 h-6" />
              </span>
              <p className="text-sm text-ink-2">Aucun ajustement enregistré</p>
            </div>
          )}
          {!historyLoading && history.length > 0 && (
            <>
              {/* Mobile: cards */}
              <ul className="sm:hidden flex flex-col gap-2">
                {history.map((h) => (
                  <li key={h.id} className="well flex items-start gap-3 p-3">
                    <Delta value={h.qty_delta} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-ink">{h.productName}</div>
                      <div className="text-xs text-ink-3 tabular">{h.sku} · {new Date(h.created_at).toLocaleString('fr-FR')}</div>
                      <div className="mt-1 text-xs text-ink-2 break-words">{h.note || '-'}</div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Tablet & desktop: table */}
              <div className="hidden sm:block table-shell overflow-x-auto">
                <table className="table-pro">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Produit</th>
                      <th className="text-right">Delta</th>
                      <th>Raison</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="whitespace-nowrap tabular text-ink-3">{new Date(h.created_at).toLocaleString('fr-FR')}</td>
                        <td>
                          <span className="block text-ink font-medium">{h.productName}</span>
                          <span className="block text-xs text-ink-3 tabular">{h.sku}</span>
                        </td>
                        <td className="text-right"><Delta value={h.qty_delta} /></td>
                        <td className="text-xs">{h.note || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Panel>
      </div>
    </>
  )
}

function Delta({ value }: { value: number }) {
  const positive = value >= 0
  return (
    <span className={`inline-flex flex-col items-end shrink-0 ${positive ? 'text-ok-ink' : 'text-crit-ink'}`}>
      <span className="type-numeral text-base leading-none">
        {positive ? '+' : ''}{value}
      </span>
      <span className="mt-1 text-[11px] font-medium">{positive ? 'Ajout' : 'Perte'}</span>
    </span>
  )
}

function Thumb({ path, name, size = 'md' }: { path: string | null; name: string; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'w-8 h-8' : 'w-10 h-10'
  return (
    <span className={`${box} shrink-0 rounded-ctrl overflow-hidden bg-metal/15 ring-1 ring-metal/25 inline-flex`}>
      {path ? (
        <img src={thumbUrl(path)!} alt={name} className="w-full h-full object-cover" />
      ) : (
        <span className="w-full h-full flex items-center justify-center text-ink-3">
          <Icon name="image" className="w-4 h-4" />
        </span>
      )}
    </span>
  )
}
