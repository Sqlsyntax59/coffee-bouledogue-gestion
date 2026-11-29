'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import Icon, { type IconName } from '@/components/ui/Icon'
import Modal from '@/components/Modal'
import TvPreview, { type TvPreviewHandle } from '@/components/shop-tv/TvPreview'
import LayoutBoard from '@/components/shop-tv/LayoutBoard'
import SectionInspector from '@/components/shop-tv/SectionInspector'
import { describeError, shopTvApi, type ApiError, type ShopTvState } from '@/components/shop-tv/client'
import { THEMES, isTheme, labelOf, sameContent, themeLabel, validateSections, withMissingCategories, type Layout, type Section, type Theme } from '@/lib/shopTv/layout'

type Remote = { published: Layout | null; draft: Layout | null; draftRevision: string | null }
type Toast = { id: number; kind: 'ok' | 'crit' | 'info'; text: string }
type Busy = null | 'load' | 'save' | 'publish' | 'restore'
type Conflict = { action: 'save' | 'publish'; remote: Layout | null; remoteRevision: string | null }
/** Instantané de l'état local (historique d'annulation) : disposition + thème. */
type Snap = { s: Section[]; t: Theme | null }

const COALESCE_MS = 800
const HISTORY_MAX = 100

function fmtDate(iso?: string | null) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function ShopTvPage() {
  const [state, setState] = useState<Omit<ShopTvState, 'published' | 'draft' | 'draftRevision'> | null>(null)
  const [remote, setRemote] = useState<Remote>({ published: null, draft: null, draftRevision: null })
  const [loadError, setLoadError] = useState<string | null>(null)
  const [local, setLocal] = useState<Section[] | null>(null)
  const [theme, setTheme] = useState<Theme | null>(null)
  const [past, setPast] = useState<Snap[]>([])
  const [mode, setMode] = useState<'view' | 'edit'>('view')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy>('load')
  const [confirm, setConfirm] = useState<null | 'publish' | 'restore'>(null)
  const [restoreAck, setRestoreAck] = useState(false)
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [startChoice, setStartChoice] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const [pseudoFs, setPseudoFs] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [liveMsg, setLiveMsg] = useState('')
  const [previewStatus, setPreviewStatus] = useState({ loaded: false, slow: false, acked: false, lastSentAt: null as number | null })
  const previewRef = useRef<TvPreviewHandle>(null)
  const lastEdit = useRef<{ key: string; at: number } | null>(null)
  const busyRef = useRef<Busy>('load')

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-3), { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'crit' ? 9000 : 4500)
  }, [])

  const setBusyBoth = (b: Busy) => {
    busyRef.current = b
    setBusy(b)
  }

  /** Référence « enregistrée » : le brouillon VPS, sinon la disposition publiée. */
  const savedLayout = remote.draft ?? remote.published ?? null
  const saved = savedLayout?.sections ?? null
  const localDirty = !!local && !!savedLayout && !sameContent({ sections: local, theme }, savedLayout)
  const draftUnpublished = !!remote.draft && !!remote.published && !sameContent(remote.draft, remote.published)
  const localErrors = useMemo(() => {
    if (!local) return []
    const v = validateSections(local)
    return v.ok ? [] : v.errors
  }, [local])

  const load = useCallback(
    async (opts: { keepLocal: boolean }) => {
      setBusyBoth('load')
      const r = await shopTvApi.state()
      setBusyBoth(null)
      if (!r.ok) {
        setLoadError(describeError(r.err))
        return
      }
      const { published, draft, draftRevision, ...rest } = r.data
      setLoadError(null)
      setState(rest)
      setRemote({ published, draft, draftRevision })
      if (!opts.keepLocal) {
        const base = draft ?? published
        setLocal(base ? withMissingCategories(base.sections, rest.categories) : null)
        setTheme(base?.theme ?? null)
        setPast([])
        setStartChoice(!!draft && !!published && !sameContent(draft, published))
      }
    },
    []
  )

  useEffect(() => {
    load({ keepLocal: false })
  }, [load])

  // Avertit avant de quitter la page avec des modifications locales non enregistrées
  useEffect(() => {
    if (!localDirty) return
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBefore)
    return () => window.removeEventListener('beforeunload', onBefore)
  }, [localDirty])

  const announce = useCallback((msg: string) => setLiveMsg(msg), [])

  const applyChange = useCallback(
    (next: Section[], label: string) => {
      if (!local) return
      const key = label.split(':')[0]
      const now = Date.now()
      const coalesce = lastEdit.current && lastEdit.current.key === key && now - lastEdit.current.at < COALESCE_MS
      lastEdit.current = { key, at: now }
      if (!coalesce) setPast((p) => [...p.slice(-HISTORY_MAX + 1), { s: local, t: theme }])
      setLocal(next)
      setStartChoice(false)
      announce(label)
    },
    [local, theme, announce]
  )

  const changeTheme = (next: Theme | null) => {
    if (!local || next === theme) return
    setPast((p) => [...p.slice(-HISTORY_MAX + 1), { s: local, t: theme }])
    lastEdit.current = null
    setTheme(next)
    setStartChoice(false)
    announce(`Thème : ${themeLabel(next)}`)
  }

  const undo = useCallback(() => {
    if (past.length === 0) return
    const prev = past[past.length - 1]
    setLocal(prev.s)
    setTheme(prev.t)
    setPast(past.slice(0, -1))
    lastEdit.current = null
    announce('Dernière modification annulée')
  }, [past, announce])

  const discard = () => {
    if (!saved || !local) return
    setPast((p) => [...p, { s: local, t: theme }])
    setLocal(withMissingCategories(saved, state?.categories ?? []))
    setTheme(savedLayout?.theme ?? null)
    lastEdit.current = null
    toast('info', 'Modifications locales abandonnées')
  }

  // Ctrl/⌘+Z en édition (hors champs de saisie)
  useEffect(() => {
    if (mode !== 'edit') return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable]')) return
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, undo])

  const handleWriteError = (err: ApiError, action: 'save' | 'publish') => {
    if (err.status === 409 && err.code === 'draft_conflict') {
      setConflict({ action, remote: err.remote ?? null, remoteRevision: err.remoteRevision ?? null })
      return
    }
    toast('crit', describeError(err))
  }

  const saveDraft = async (force = false) => {
    if (!local || busyRef.current) return
    if (localErrors.length) return toast('crit', localErrors[0])
    setBusyBoth('save')
    const r = await shopTvApi.saveDraft(local, theme, remote.draftRevision, force)
    setBusyBoth(null)
    if (!r.ok) return handleWriteError(r.err, 'save')
    setRemote((x) => ({ ...x, draft: r.data.draft, draftRevision: r.data.draftRevision }))
    lastEdit.current = null
    toast('ok', 'Brouillon enregistré sur le VPS (la disposition publiée est inchangée)')
  }

  const publish = async (force = false) => {
    if (!local || busyRef.current) return
    if (localErrors.length) return toast('crit', localErrors[0])
    setConfirm(null)
    setBusyBoth('publish')
    const r = await shopTvApi.publish(local, theme, remote.draftRevision, force)
    setBusyBoth(null)
    if (!r.ok) return handleWriteError(r.err, 'publish')
    setRemote({ published: r.data.published ?? null, draft: r.data.draft, draftRevision: r.data.draftRevision })
    lastEdit.current = null
    toast(
      'ok',
      state?.config.phase === 'production'
        ? 'Disposition publiée et relue : l’écran du shop l’affichera sous 10 secondes environ'
        : 'Disposition publiée et relue sur le VPS (environnement de test : l’écran du shop n’est pas encore relié au nouveau moteur)'
    )
  }

  const restore = async () => {
    if (busyRef.current) return
    setConfirm(null)
    setRestoreAck(false)
    setBusyBoth('restore')
    const r = await shopTvApi.restore()
    setBusyBoth(null)
    if (!r.ok) return toast('crit', describeError(r.err))
    setRemote({ published: r.data.published ?? null, draft: r.data.draft, draftRevision: r.data.draftRevision })
    const base = r.data.draft ?? r.data.published
    if (base) setLocal(withMissingCategories(base.sections, state?.categories ?? []))
    setTheme(base?.theme ?? null)
    setPast([])
    setStartChoice(false)
    toast('ok', 'Disposition d’origine restaurée (brouillon et version publiée)')
  }

  const resolveConflict = (choice: 'remote' | 'force') => {
    const c = conflict
    setConflict(null)
    if (!c) return
    if (choice === 'remote') {
      setRemote((x) => ({ ...x, draft: c.remote, draftRevision: c.remoteRevision }))
      const base = c.remote ?? remote.published
      if (base && local) {
        setPast((p) => [...p, { s: local, t: theme }])
        setLocal(withMissingCategories(base.sections, state?.categories ?? []))
        setTheme(base.theme ?? null)
      }
      toast('info', 'Brouillon distant chargé')
    } else if (c.action === 'save') saveDraft(true)
    else publish(true)
  }

  const refresh = async () => {
    previewRef.current?.reload()
    await load({ keepLocal: localDirty })
    toast('info', localDirty ? 'Données actualisées (vos modifications locales sont conservées)' : 'Données actualisées')
  }

  const fullscreen = async () => {
    const el = previewRef.current?.element
    if (el && document.fullscreenEnabled && el.requestFullscreen) {
      try {
        await el.requestFullscreen()
        return
      } catch {}
    }
    setPseudoFs(true) // repli (ex. iPhone : pas d'API plein écran sur les éléments)
  }

  useEffect(() => {
    if (!pseudoFs) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPseudoFs(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pseudoFs])

  const startFrom = (which: 'draft' | 'published') => {
    const base = which === 'draft' ? remote.draft : remote.published
    if (base && local) {
      setPast((p) => [...p, { s: local, t: theme }])
      setLocal(withMissingCategories(base.sections, state?.categories ?? []))
      setTheme(base.theme ?? null)
    }
    setStartChoice(false)
  }

  const config = state?.config
  const editing = mode === 'edit' && !!local
  const previewSrc = editing ? config?.draftUrl : config?.menuUrl
  const selected = editing && selectedId ? local!.find((s) => s.id === selectedId) ?? null : null
  const unknownIds = local && state?.categories.length ? local.filter((s) => !state.categories.some((c) => c.id === s.id)).map((s) => s.id) : []
  const publishedAt = fmtDate(remote.published?.updatedAt)
  const draftAt = fmtDate(remote.draft?.updatedAt)
  const isolated = config?.phase !== 'production'

  return (
    <div className="pb-24 lg:pb-0">
      <PageHeader
        title="Écran du shop"
        description="Prévisualisez le menu de la télévision du shop et ajustez la disposition des catégories. Les produits et les prix se modifient toujours dans Google Sheets."
      />

      <div className="tv-toolbar grid grid-cols-2 sm:flex sm:flex-wrap gap-2 -mt-2 mb-5" role="toolbar" aria-label="Commandes de l’écran">
        {config?.sheetsUrl ? (
          <a className="btn btn-secondary" href={config.sheetsUrl} target="_blank" rel="noopener noreferrer">
            <Icon name="sheet" className="w-4 h-4" /> Google Sheets
          </a>
        ) : (
          <button type="button" className="btn btn-secondary" disabled title="Adresse du Google Sheets non configurée (COFFEE_SHEETS_URL)">
            <Icon name="sheet" className="w-4 h-4" /> Google Sheets
          </button>
        )}
        {config?.menuUrl ? (
          <a className="btn btn-secondary" href={config.menuUrl} target="_blank" rel="noopener noreferrer">
            <Icon name="external" className="w-4 h-4" /> Ouvrir dans un nouvel onglet
          </a>
        ) : (
          <button type="button" className="btn btn-secondary" disabled>
            <Icon name="external" className="w-4 h-4" /> Ouvrir dans un nouvel onglet
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={refresh} disabled={busy === 'load'}>
          <Icon name="refresh" className={`w-4 h-4 ${busy === 'load' ? 'animate-spin' : ''}`} /> Actualiser
        </button>
        <button type="button" className="btn btn-secondary" onClick={fullscreen} disabled={!previewSrc}>
          <Icon name="expand" className="w-4 h-4" /> Plein écran
        </button>
        <button
          type="button"
          className={`${editing ? 'btn btn-outline' : 'btn btn-primary'} col-span-2 sm:col-span-1`}
          onClick={() => setMode(editing ? 'view' : 'edit')}
          disabled={!local}
          aria-pressed={editing}
        >
          <Icon name={editing ? 'eye' : 'edit'} className="w-4 h-4" /> {editing ? 'Terminer l’édition' : 'Modifier la disposition'}
        </button>
      </div>

      {config && isolated && (
        <div className="alert alert-info mb-4 text-sm" role="note">
          <Icon name="info" className="w-4 h-4 shrink-0" />
          <span>
            <strong className="text-ink">Phase de test.</strong> L’aperçu utilise l’environnement de démonstration du VPS. La télévision du shop affiche
            encore l’ancien moteur : une publication ne modifie pas l’écran réel tant qu’Hermes n’a pas promu le nouveau moteur.
          </span>
        </div>
      )}
      {loadError && (
        <div className="alert alert-crit mb-4 text-sm" role="alert">
          <Icon name="alert" className="w-4 h-4 shrink-0" />
          <span>Impossible de charger l’état de l’écran : {loadError}</span>
        </div>
      )}

      <div
        className={`grid gap-4 lg:gap-5 grid-cols-1 ${
          panelOpen ? 'lg:grid-cols-[minmax(0,1fr)_400px] max-lg:landscape:sm:grid-cols-[minmax(0,1fr)_minmax(300px,42%)]' : ''
        }`}
      >
        {/* Prévisualisation */}
        <section aria-label="Prévisualisation du menu TV" className="min-w-0">
          {/* Sur mobile portrait en édition, l'aperçu reste visible pendant que le plan défile dessous */}
          <div
            data-testid="preview-sticky"
            className={editing ? 'max-lg:portrait:sticky max-lg:portrait:top-[72px] max-lg:portrait:z-20 max-lg:portrait:bg-canvas/90 max-lg:portrait:backdrop-blur-md max-lg:portrait:pb-2 max-lg:portrait:-mx-1 max-lg:portrait:px-1' : ''}
          >
          <div className={pseudoFs ? 'fixed inset-0 z-[95] bg-black grid place-items-center' : ''}>
            {pseudoFs && (
              <button type="button" className="btn btn-secondary absolute top-3 right-3 z-10" onClick={() => setPseudoFs(false)}>
                <Icon name="close" className="w-4 h-4" /> Quitter le plein écran
              </button>
            )}
            {previewSrc && config?.origin ? (
              <TvPreview
                ref={previewRef}
                src={previewSrc}
                targetOrigin={config.origin}
                sections={editing ? local : null}
                theme={editing ? theme : null}
                title={editing ? 'Aperçu du brouillon du menu TV' : 'Menu TV publié'}
                onStatus={setPreviewStatus}
              />
            ) : (
              <div className="aspect-video rounded-card well grid place-items-center text-sm text-ink-3">
                {busy === 'load' ? 'Chargement…' : 'Prévisualisation indisponible (URL du menu TV non configurée)'}
              </div>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
            <span className={`chip ${editing ? 'chip-amber' : 'chip-muted'}`}>{editing ? 'Aperçu : modifications locales' : 'Aperçu : version publiée'}</span>
            {editing && (
              <span data-testid="preview-sync">
                {previewStatus.acked
                  ? 'Aperçu instantané confirmé par le moteur TV'
                  : previewStatus.lastSentAt
                    ? 'Aperçu instantané transmis (sans accusé de réception du moteur)'
                    : 'En attente du chargement du moteur TV'}
              </span>
            )}
            {!panelOpen && (
              <button type="button" className="btn btn-ghost btn-sm ml-auto hidden lg:inline-flex" onClick={() => setPanelOpen(true)}>
                <Icon name="panel" className="w-4 h-4" /> Afficher le panneau
              </button>
            )}
          </div>
          </div>
          {editing && local && (
            <div className="mt-4 glass p-3 sm:p-4" data-testid="layout-board">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="text-[15px] font-semibold text-ink">Plan de l’écran</h2>
                <p className="text-xs text-ink-3">
                  Glissez une section par sa poignée <Icon name="grip" className="inline w-3.5 h-3.5" strokeWidth={3} /> (souris ou doigt), ou
                  sélectionnez-la pour utiliser les commandes.
                </p>
              </div>
              <LayoutBoard
                sections={local}
                categories={state?.categories ?? []}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onChange={applyChange}
                announce={announce}
              />
            </div>
          )}
        </section>

        {/* Panneau de configuration */}
        {panelOpen && (
          <aside aria-label="Panneau de configuration" className="glass min-w-0 animate-rise lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto max-lg:landscape:sticky max-lg:landscape:top-[76px] max-lg:landscape:self-start max-lg:landscape:max-h-[calc(100dvh-5.5rem)] max-lg:landscape:overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 pt-4">
              <h2 className="text-[16px] font-semibold text-ink">{editing ? 'Disposition' : 'État'}</h2>
              <button type="button" className="btn btn-ghost btn-sm hidden lg:inline-flex" onClick={() => setPanelOpen(false)} aria-label="Masquer le panneau">
                <Icon name="panel" className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-5">
              {editing ? (
                <details className="group rounded-ctrl ring-1 ring-metal/25 px-3 py-2">
                  <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-sm text-ink-2 min-h-[36px]">
                    <span>
                      État :{' '}
                      {localDirty ? <span className="chip chip-warn">Non enregistrées</span> : draftUnpublished ? <span className="chip chip-amber">Brouillon non publié</span> : <span className="chip chip-muted">À jour</span>}
                    </span>
                    <Icon name="chevronDown" className="w-4 h-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="pt-3">
                  <StatusList
                    apiReachable={state?.api.reachable ?? null}
                    problems={state?.api.problems ?? []}
                    publishedAt={publishedAt}
                    publishedTheme={remote.published?.theme ?? null}
                    draftAt={draftAt}
                    hasDraft={!!remote.draft}
                    draftUnpublished={draftUnpublished}
                    localDirty={localDirty}
                    loading={busy === 'load' && !state}
                  />
                  </div>
                </details>
              ) : (
                <StatusList
                  apiReachable={state?.api.reachable ?? null}
                  problems={state?.api.problems ?? []}
                  publishedAt={publishedAt}
                  publishedTheme={remote.published?.theme ?? null}
                  draftAt={draftAt}
                  hasDraft={!!remote.draft}
                  draftUnpublished={draftUnpublished}
                  localDirty={localDirty}
                  loading={busy === 'load' && !state}
                />
              )}

              {!editing && local && (
                <button type="button" className="btn btn-primary w-full" onClick={() => setMode('edit')}>
                  <Icon name="edit" className="w-4 h-4" /> Modifier la disposition
                </button>
              )}

              {editing && local && (
                <>
                  {startChoice && (
                    <div className="alert alert-warn text-sm flex-col !items-start gap-2" role="group" aria-label="Point de départ">
                      <p>Un brouillon enregistré diffère de la version publiée. Il est chargé par défaut.</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => startFrom('draft')}>Reprendre le brouillon</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => startFrom('published')}>Partir de la version publiée</button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="tv-theme" className="field-label">Thème de l’écran</label>
                    <select
                      id="tv-theme"
                      className="field"
                      value={theme ?? ''}
                      onChange={(e) => changeTheme(isTheme(e.target.value) ? e.target.value : null)}
                    >
                      <option value="">{themeLabel(null)}</option>
                      {THEMES.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                    <p className="mt-1.5 text-xs text-ink-3">Change uniquement l’image de fond : produits, prix et disposition restent identiques.</p>
                  </div>

                  {unknownIds.length > 0 && (
                    <p className="text-xs text-warn-ink">Absente(s) du catalogue actuel : {unknownIds.join(', ')}</p>
                  )}

                  <div className="hairline" />
                  {selected ? (
                    <SectionInspector sections={local} section={selected} categories={state?.categories ?? []} onChange={applyChange} />
                  ) : (
                    <p className="text-sm text-ink-3">Sélectionnez une section pour régler sa position, sa largeur, sa hauteur, la taille du texte et l’espacement.</p>
                  )}

                  {localErrors.length > 0 && (
                    <div className="alert alert-crit text-xs" role="alert">
                      {localErrors.join(' · ')}
                    </div>
                  )}

                  <div className="hairline" />
                  <div className="hidden lg:grid max-lg:landscape:grid grid-cols-2 gap-2">
                    <ActionButtons
                      canUndo={past.length > 0}
                      localDirty={localDirty}
                      busy={busy}
                      invalid={localErrors.length > 0}
                      onUndo={undo}
                      onDiscard={discard}
                      onSave={() => saveDraft()}
                      onPublish={() => setConfirm('publish')}
                    />
                  </div>

                  <div className="rounded-ctrl ring-1 ring-crit/30 p-3 space-y-2">
                    <p className="text-xs text-ink-3">
                      <strong className="text-crit-ink">Zone sensible.</strong> Restaure la disposition d’origine sur le brouillon <em>et</em> sur la version
                      publiée.
                    </p>
                    <button type="button" className="btn btn-danger-ghost btn-sm w-full" disabled={!!busy} onClick={() => setConfirm('restore')}>
                      Restaurer la disposition d’origine
                    </button>
                  </div>
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Barre d'actions mobile (portrait) */}
      {editing && (
        <div className="lg:hidden landscape:hidden fixed z-30 inset-x-0 bottom-0 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
          <div className="glass backdrop-blur-xl rounded-card grid grid-cols-4 gap-1.5 p-1.5" role="toolbar" aria-label="Actions de la disposition">
            <ActionButtons
              compact
              canUndo={past.length > 0}
              localDirty={localDirty}
              busy={busy}
              invalid={localErrors.length > 0}
              onUndo={undo}
              onDiscard={discard}
              onSave={() => saveDraft()}
              onPublish={() => setConfirm('publish')}
            />
          </div>
        </div>
      )}

      <Modal isOpen={confirm === 'publish'} onClose={() => setConfirm(null)} title="Publier la disposition ?">
        <div className="space-y-4 text-sm text-ink-2">
          <p>
            La disposition actuelle de l’éditeur va être enregistrée comme brouillon, puis publiée comme version officielle (<code>layout.json</code>).
          </p>
          <p>
            Thème : <strong className="text-ink">{themeLabel(theme)}</strong>
            {(remote.published?.theme ?? null) !== theme && <span className="chip chip-amber ml-2">changement</span>}
          </p>
          {isolated ? (
            <p className="alert alert-info">
              Phase de test : la télévision du shop utilise encore l’ancien moteur et n’affichera pas cette disposition. Seule la démonstration
              /coffee-preview/ sera mise à jour.
            </p>
          ) : (
            <p className="alert alert-warn">La télévision du shop affichera cette disposition sous 10 secondes environ.</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>Annuler</button>
            <button type="button" className="btn btn-primary" onClick={() => publish()} disabled={!!busy}>
              <Icon name="upload" className="w-4 h-4" /> Confirmer la publication
            </button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={confirm === 'restore'} onClose={() => { setConfirm(null); setRestoreAck(false) }} title="Restaurer la disposition d’origine ?">
        <div className="space-y-4 text-sm text-ink-2">
          <p>
            Cette action remplace <strong className="text-ink">le brouillon et la version publiée</strong> par la disposition d’origine (6 sections, 4
            colonnes). Elle est différente de « Annuler », qui ne concerne que vos modifications locales.
          </p>
          <p className="text-xs text-ink-3">Le VPS conserve une sauvegarde de l’ancienne version publiée.</p>
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" className="checkbox mt-0.5" checked={restoreAck} onChange={(e) => setRestoreAck(e.target.checked)} />
            <span>Je confirme vouloir restaurer la disposition d’origine.</span>
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => { setConfirm(null); setRestoreAck(false) }}>Annuler</button>
            <button type="button" className="btn btn-danger" onClick={restore} disabled={!restoreAck || !!busy}>Restaurer</button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!conflict} onClose={() => setConflict(null)} title="Brouillon modifié ailleurs">
        <div className="space-y-4 text-sm text-ink-2">
          <p>Le brouillon enregistré sur le VPS a changé depuis que vous l’avez chargé (autre onglet, autre appareil ou autre personne).</p>
          {conflict?.remote && local && (
            <p className="text-xs text-ink-3">
              Version distante : {conflict.remote.sections.filter((s) => s.visible).map((s) => labelOf(s, state?.categories ?? [])).join(', ')}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setConflict(null)}>Annuler</button>
            <button type="button" className="btn btn-secondary" onClick={() => resolveConflict('remote')}>Charger la version distante</button>
            <button type="button" className="btn btn-primary" onClick={() => resolveConflict('force')}>
              {conflict?.action === 'publish' ? 'Publier mes modifications' : 'Écraser avec mes modifications'}
            </button>
          </div>
        </div>
      </Modal>

      <p className="sr-only" aria-live="polite">{liveMsg}</p>
      <div className="fixed z-[85] right-3 bottom-24 lg:bottom-4 flex flex-col gap-2 w-[min(420px,calc(100vw-1.5rem))]" aria-live="polite" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`alert ${t.kind === 'ok' ? 'alert-ok' : t.kind === 'crit' ? 'alert-crit' : 'alert-info'} text-sm glass backdrop-blur-xl animate-rise`}>
            <Icon name={t.kind === 'ok' ? 'check' : t.kind === 'crit' ? 'alert' : 'info'} className="w-4 h-4 shrink-0" />
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function StatusList(p: {
  apiReachable: boolean | null
  problems: string[]
  publishedAt: string | null
  publishedTheme: Theme | null
  draftAt: string | null
  hasDraft: boolean
  draftUnpublished: boolean
  localDirty: boolean
  loading: boolean
}) {
  if (p.loading) return <div className="skeleton h-28 rounded-ctrl" aria-label="Chargement de l’état" />
  const row = (icon: IconName, label: string, value: React.ReactNode, testid: string) => (
    <li className="flex items-start gap-3" data-testid={testid}>
      <Icon name={icon} className="w-4 h-4 mt-0.5 shrink-0 text-ink-3" />
      <span className="min-w-0">
        <span className="block text-xs text-ink-3">{label}</span>
        <span className="block text-sm text-ink">{value}</span>
      </span>
    </li>
  )
  return (
    <ul className="space-y-3">
      {row(
        'bolt',
        'API de disposition (VPS)',
        p.apiReachable === null ? '—' : (
          <span className={`chip ${p.apiReachable && p.problems.length === 0 ? 'chip-ok' : p.apiReachable ? 'chip-warn' : 'chip-crit'}`}>
            {p.apiReachable ? (p.problems.length ? 'Joignable, réponses partielles' : 'Joignable') : 'Injoignable'}
          </span>
        ),
        'status-api'
      )}
      {p.problems.length > 0 && <li className="text-xs text-warn-ink pl-7">{p.problems.join(' · ')}</li>}
      <li className="text-[11px] text-ink-3 pl-7 -mt-1">Ne renseigne pas sur l’état de la télévision (allumée ou non).</li>
      {row('upload', 'Dernière publication', p.publishedAt ?? 'Date non fournie par le VPS', 'status-published')}
      {row('image', 'Thème affiché sur la TV', themeLabel(p.publishedTheme), 'status-theme')}
      {row(
        'save',
        'Brouillon VPS',
        !p.hasDraft ? 'Aucun brouillon' : (
          <>
            {p.draftUnpublished ? <span className="chip chip-amber">Non publié</span> : <span className="chip chip-muted">Identique à la version publiée</span>}
            {p.draftAt && <span className="block text-xs text-ink-3 mt-1">Enregistré le {p.draftAt}</span>}
          </>
        ),
        'status-draft'
      )}
      {row(
        'edit',
        'Modifications locales',
        p.localDirty ? <span className="chip chip-warn">Non enregistrées</span> : <span className="chip chip-muted">Aucune</span>,
        'status-local'
      )}
    </ul>
  )
}

function ActionButtons(p: {
  compact?: boolean
  canUndo: boolean
  localDirty: boolean
  busy: Busy
  invalid: boolean
  onUndo: () => void
  onDiscard: () => void
  onSave: () => void
  onPublish: () => void
}) {
  const c = p.compact
  const cls = c ? 'btn h-12 px-1 flex-col !gap-0.5 text-[11px]' : 'btn'
  return (
    <>
      <button type="button" className={`${cls} btn-secondary`} onClick={p.onUndo} disabled={!p.canUndo || !!p.busy} title="Ctrl+Z">
        <Icon name="undo" className="w-4 h-4" /> Annuler
      </button>
      <button type="button" className={`${cls} btn-ghost ring-1 ring-inset ring-metal/30`} onClick={p.onDiscard} disabled={!p.localDirty || !!p.busy}>
        <Icon name="close" className="w-4 h-4" /> {c ? 'Abandonner' : 'Abandonner les modifications'}
      </button>
      <button type="button" className={`${cls} btn-secondary`} onClick={p.onSave} disabled={!p.localDirty || p.invalid || !!p.busy}>
        <Icon name="save" className={`w-4 h-4 ${p.busy === 'save' ? 'animate-pulse' : ''}`} /> {c ? 'Enregistrer' : p.busy === 'save' ? 'Enregistrement…' : 'Enregistrer le brouillon'}
      </button>
      <button type="button" className={`${cls} btn-primary`} onClick={p.onPublish} disabled={p.invalid || !!p.busy}>
        <Icon name="upload" className={`w-4 h-4 ${p.busy === 'publish' ? 'animate-pulse' : ''}`} /> {c ? 'Publier' : p.busy === 'publish' ? 'Publication…' : 'Publier sur la TV'}
      </button>
    </>
  )
}
