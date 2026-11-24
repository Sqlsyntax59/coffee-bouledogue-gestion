'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { supabase } from '@/lib/supabaseClient'
import { formatEUR, parsePrice } from '@/lib/money'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { Kpi, LoadingState, SkeletonBlock } from '@/components/ui/charts'

type Product = { id: string; sku: string; name: string }

const toText = (v: number | undefined) => (v === undefined ? '' : v.toFixed(2).replace('.', ','))

/**
 * Per-depot tariffs (BIZ-03): a depot price overrides the product's default HT
 * price; an empty field means "use the default price". Supplier only (RLS).
 */
export default function RetailerPricesPage() {
  const params = useParams<{ retailerId: string }>()
  const retailerId = params.retailerId

  const [retailerName, setRetailerName] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [defaults, setDefaults] = useState<Map<string, number>>(new Map())
  const [saved, setSaved] = useState<Map<string, number>>(new Map())
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'crit'; text: string } | null>(null)

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retailerId])

  async function load() {
    setLoading(true)
    try {
      const [{ data: retailer }, { data: prods, error: pErr }, { data: defs, error: dErr }, { data: exc, error: eErr }] = await Promise.all([
        supabase.from('retailers').select('id, name').eq('id', retailerId).maybeSingle(),
        supabase.from('products').select('id, sku, name').eq('is_active', true).order('sku'),
        supabase.from('product_prices').select('product_id, default_price_ht'),
        supabase.from('retailer_product_prices').select('product_id, price_ht').eq('retailer_id', retailerId),
      ])
      if (pErr || dErr || eErr) throw pErr || dErr || eErr
      if (!retailer) {
        setNotFound(true)
        return
      }
      setRetailerName(retailer.name)
      setProducts(prods || [])
      setDefaults(new Map((defs || []).map((d) => [d.product_id, Number(d.default_price_ht)])))
      const savedMap = new Map((exc || []).map((e) => [e.product_id, Number(e.price_ht)]))
      setSaved(savedMap)
      const initial: Record<string, string> = {}
      ;(prods || []).forEach((p) => (initial[p.id] = toText(savedMap.get(p.id))))
      setDrafts(initial)
    } catch (err: any) {
      console.error(err)
      setMessage({ kind: 'crit', text: `Erreur : ${err.message || 'chargement impossible'}` })
    } finally {
      setLoading(false)
    }
  }

  // Draft analysis: invalid entries, pending upserts and deletions
  const analysis = useMemo(() => {
    const invalid = new Set<string>()
    const upserts: { retailer_id: string; product_id: string; price_ht: number; updated_at: string }[] = []
    const deletions: string[] = []
    const now = new Date().toISOString()
    for (const p of products) {
      const text = (drafts[p.id] ?? '').trim()
      const parsed = parsePrice(text)
      const current = saved.get(p.id)
      if (text !== '' && parsed === null) {
        invalid.add(p.id)
        continue
      }
      if (parsed === null && current !== undefined) deletions.push(p.id)
      else if (parsed !== null && parsed !== current) upserts.push({ retailer_id: retailerId, product_id: p.id, price_ht: parsed, updated_at: now })
    }
    return { invalid, upserts, deletions, pending: upserts.length + deletions.length }
  }, [drafts, products, saved, retailerId])

  // Price that will apply for each product with the current drafts
  const applied = (productId: string): number | undefined => {
    const parsed = parsePrice((drafts[productId] ?? '').trim())
    if (parsed !== null) return parsed
    return defaults.get(productId)
  }

  const exceptionsCount = products.filter((p) => parsePrice((drafts[p.id] ?? '').trim()) !== null).length
  const unpricedCount = products.filter((p) => applied(p.id) === undefined).length

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? products.filter((p) => `${p.sku} ${p.name}`.toLowerCase().includes(q)) : products
  }, [products, query])

  async function handleSave() {
    if (analysis.invalid.size > 0 || analysis.pending === 0) return
    setSaving(true)
    setMessage(null)
    try {
      if (analysis.upserts.length > 0) {
        const { error } = await supabase.from('retailer_product_prices').upsert(analysis.upserts)
        if (error) throw error
      }
      if (analysis.deletions.length > 0) {
        const { error } = await supabase
          .from('retailer_product_prices')
          .delete()
          .eq('retailer_id', retailerId)
          .in('product_id', analysis.deletions)
        if (error) throw error
      }
      setMessage({ kind: 'ok', text: 'Tarifs enregistrés' })
      await load()
    } catch (err: any) {
      setMessage({ kind: 'crit', text: `Erreur : ${err.message || "échec de l'enregistrement"}` })
    } finally {
      setSaving(false)
    }
  }

  const back = (
    <Link href="/supplier/retailers" className="link inline-flex items-center gap-1.5 text-sm">
      <Icon name="arrowLeft" className="w-4 h-4" />
      Retour à la gestion des dépôts
    </Link>
  )

  if (notFound) {
    return (
      <>
        <PageHeader title="Tarifs" back={back} />
        <div className="alert alert-crit" role="alert">
          <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
          <p>Dépôt introuvable : il a peut-être été supprimé.</p>
        </div>
      </>
    )
  }

  const priceInput = (p: Product, variant: 'm' | 'd') => {
    const def = defaults.get(p.id)
    const isInvalid = analysis.invalid.has(p.id)
    return (
      <div className="relative">
        <input
          id={`depot-price-${variant}-${p.id}`}
          type="text"
          inputMode="decimal"
          value={drafts[p.id] ?? ''}
          onChange={(e) => {
            setDrafts((d) => ({ ...d, [p.id]: e.target.value }))
            if (message?.kind === 'ok') setMessage(null)
          }}
          placeholder={def !== undefined ? def.toFixed(2).replace('.', ',') : 'Prix par défaut'}
          aria-label={`Prix du dépôt pour ${p.sku}`}
          aria-invalid={isInvalid}
          className={`field tabular !min-h-11 pr-8 ${isInvalid ? '!border-crit' : ''}`}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" aria-hidden="true">€</span>
      </div>
    )
  }

  const appliedCell = (p: Product) => {
    const value = applied(p.id)
    const exception = parsePrice((drafts[p.id] ?? '').trim()) !== null
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-2">
        {value === undefined ? (
          <span className="chip chip-crit">Sans prix</span>
        ) : (
          <span className="qty-amber">{formatEUR(value)}</span>
        )}
        {exception && <span className="chip chip-amber">Exception</span>}
      </span>
    )
  }

  return (
    <>
      <PageHeader
        title={retailerName ? `Tarifs : ${retailerName}` : 'Tarifs'}
        back={back}
        description="Prix de cession HT appliqués à ce dépôt. Laissez un champ vide pour appliquer le prix par défaut du produit."
      />

      <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mb-6">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-[104px] sm:h-[148px] rounded-card sm:rounded-panel" />)
        ) : (
          <>
            <Kpi label="Produits actifs" value={products.length} icon="box" sub="Au catalogue" />
            <Kpi label="Exceptions" value={exceptionsCount} icon="file" sub="Prix propres à ce dépôt" delay={60} />
            <Kpi
              label="Sans prix"
              value={unpricedCount}
              icon="alert"
              tone={unpricedCount > 0 ? 'crit' : 'ok'}
              sub={unpricedCount > 0 ? 'Comptés 0 € dans les montants' : 'Tous les produits ont un prix'}
              delay={120}
            />
          </>
        )}
      </div>

      {!loading && unpricedCount > 0 && (
        <div className="alert alert-warn mb-4" role="status">
          <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
          <p>
            {unpricedCount} produit{unpricedCount > 1 ? 's' : ''} sans prix (ni par défaut, ni pour ce dépôt) : ses ventes comptent 0 € dans les
            montants dus.
          </p>
        </div>
      )}

      <Panel
        accent
        className="animate-rise delay-1"
        title="Grille tarifaire"
        description="Prix HT, en euros."
        actions={
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Rechercher un produit</span>
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un produit…"
              className="field !min-h-10 !py-2 !pl-9 !text-sm"
            />
          </label>
        }
      >
        {loading && <LoadingState rows={6} />}

        {!loading && products.length === 0 && <p className="text-sm text-ink-3">Aucun produit actif au catalogue.</p>}

        {!loading && products.length > 0 && (
          <>
            {visible.length === 0 && <p className="py-6 text-center text-sm text-ink-3">Aucun produit ne correspond à « {query} ».</p>}

            {/* Mobile: cards */}
            {visible.length > 0 && (
              <ul className="sm:hidden flex flex-col gap-2">
                {visible.map((p) => {
                  const def = defaults.get(p.id)
                  return (
                    <li key={p.id} className="well p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-ink break-words">{p.name}</div>
                          <div className="text-xs text-ink-3 tabular">{p.sku}</div>
                        </div>
                        {appliedCell(p)}
                      </div>
                      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-end gap-3">
                        <div className="text-sm">
                          <div className="text-xs text-ink-3">Prix par défaut</div>
                          <div className="tabular text-ink-2">{def !== undefined ? formatEUR(def) : '—'}</div>
                        </div>
                        <div>
                          <label htmlFor={`depot-price-m-${p.id}`} className="block text-xs text-ink-3 mb-1">
                            Prix du dépôt
                          </label>
                          {priceInput(p, 'm')}
                        </div>
                      </div>
                      {analysis.invalid.has(p.id) && <p className="mt-1.5 text-xs text-crit-ink">Prix invalide (exemple : 12,50)</p>}
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Tablet & desktop: table */}
            {visible.length > 0 && (
              <div className="hidden sm:block table-shell">
                <table className="table-pro min-w-[680px]">
                  <thead>
                    <tr>
                      <th><span className="th-icon"><Icon name="box" />SKU</span></th>
                      <th>Produit</th>
                      <th className="text-right">Prix par défaut</th>
                      <th className="w-[12rem]"><span className="th-icon"><Icon name="edit" />Prix du dépôt</span></th>
                      <th className="text-right">Prix appliqué</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((p) => {
                      const def = defaults.get(p.id)
                      return (
                        <tr key={p.id}>
                          <td className="tabular text-ink-3">{p.sku}</td>
                          <td className="font-medium text-ink">{p.name}</td>
                          <td className="text-right tabular">{def !== undefined ? formatEUR(def) : '—'}</td>
                          <td>
                            {priceInput(p, 'd')}
                            {analysis.invalid.has(p.id) && <p className="mt-1 text-xs text-crit-ink">Prix invalide (exemple : 12,50)</p>}
                          </td>
                          <td className="text-right">{appliedCell(p)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <div className="table-footer">
                  <span>
                    {visible.length} produit{visible.length > 1 ? 's' : ''} affiché{visible.length > 1 ? 's' : ''} sur {products.length}
                  </span>
                </div>
              </div>
            )}

            {/* Save bar */}
            <div className="sticky bottom-3 z-10 mt-5">
              <div className="glass no-glint backdrop-blur-xl !rounded-card flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-ink-2" role="status">
                  {analysis.invalid.size > 0
                    ? `${analysis.invalid.size} prix invalide${analysis.invalid.size > 1 ? 's' : ''} à corriger`
                    : analysis.pending > 0
                      ? `${analysis.pending} modification${analysis.pending > 1 ? 's' : ''} non enregistrée${analysis.pending > 1 ? 's' : ''}`
                      : 'Aucune modification en attente'}
                </p>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || analysis.pending === 0 || analysis.invalid.size > 0}
                  className="btn btn-primary min-h-11"
                >
                  {saving ? (
                    <>
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />
                      Enregistrement...
                    </>
                  ) : (
                    <>
                      <Icon name="check" className="w-4 h-4" />
                      Enregistrer les tarifs
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}

        {message && (
          <div className={`alert ${message.kind === 'ok' ? 'alert-ok' : 'alert-crit'} mt-4`} role={message.kind === 'ok' ? 'status' : 'alert'}>
            <Icon name={message.kind === 'ok' ? 'check' : 'alert'} className="w-5 h-5 shrink-0 mt-px" />
            <p>{message.text}</p>
          </div>
        )}
      </Panel>
    </>
  )
}
