'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Modal from '@/components/Modal'
import { supabase } from '@/lib/supabaseClient'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { Kpi, LoadingState, SkeletonBlock } from '@/components/ui/charts'

function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />
}

export default function RetailersPage() {
  const [retailers, setRetailers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showSuccess, setShowSuccess] = useState(false)
  const [successData, setSuccessData] = useState<any>(null)

  // Form state
  const [editingRetailer, setEditingRetailer] = useState<any>(null)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [createAccess, setCreateAccess] = useState(true)
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deletingRetailer, setDeletingRetailer] = useState<any>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    loadRetailers()
  }, [])

  async function loadRetailers() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('retailers')
        .select('*')
        .order('name')

      if (error) throw error
      setRetailers(data || [])
    } catch (err: any) {
      console.error('Error loading retailers:', err)
    } finally {
      setLoading(false)
    }
  }

  function openCreateModal() {
    setName('')
    setAddress('')
    setPhone('')
    setIsActive(true)
    setCreateAccess(true)
    setEmail('')
    setError('')
    setShowCreateModal(true)
  }

  function openEditModal(retailer: any) {
    setEditingRetailer(retailer)
    setName(retailer.name)
    setAddress(retailer.address || '')
    setPhone(retailer.phone || '')
    setError('')
    setShowEditModal(true)
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text)
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        setError('Session expirée - Veuillez vous reconnecter')
        setSubmitting(false)
        return
      }

      const response = await fetch('/api/admin/create-retailer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          retailer: {
            name,
            address: address || undefined,
            phone: phone || undefined,
            is_active: isActive
          },
          createAccess,
          access: createAccess ? { email } : undefined
        })
      })

      const result = await response.json()

      if (!response.ok) {
        setError(result.error || 'Erreur lors de la création')
        return
      }

      setShowCreateModal(false)
      setSuccessData(result)
      setShowSuccess(true)
      await loadRetailers()

    } catch (err: any) {
      console.error('Submit error:', err)
      setError('Erreur de connexion au serveur')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        setError('Session expirée - Veuillez vous reconnecter')
        setSubmitting(false)
        return
      }

      const response = await fetch('/api/admin/update-retailer', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          id: editingRetailer.id,
          name,
          address: address || null,
          phone: phone || null
        })
      })

      const result = await response.json()

      if (!response.ok) {
        setError(result.error || 'Erreur lors de la mise à jour')
        return
      }

      setShowEditModal(false)
      await loadRetailers()

    } catch (err: any) {
      console.error('Edit error:', err)
      setError('Erreur de connexion au serveur')
    } finally {
      setSubmitting(false)
    }
  }

  async function toggleActive(retailer: any) {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return

      const response = await fetch('/api/admin/update-retailer', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          id: retailer.id,
          is_active: !retailer.is_active
        })
      })

      if (response.ok) {
        await loadRetailers()
      }
    } catch (err) {
      console.error('Toggle error:', err)
    }
  }

  async function handleDelete() {
    if (!deletingRetailer) return
    setDeleting(true)
    setError('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return

      const response = await fetch('/api/admin/delete-retailer', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ id: deletingRetailer.id })
      })

      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'Erreur lors de la suppression')
        return
      }

      setShowDeleteConfirm(false)
      setShowEditModal(false)
      setDeletingRetailer(null)
      await loadRetailers()
    } catch (err: any) {
      setError('Erreur de connexion au serveur')
    } finally {
      setDeleting(false)
    }
  }

  const activeCount = retailers.filter((r) => r.is_active).length
  const inactiveCount = retailers.length - activeCount

  const statusButton = (r: any) => (
    <button
      type="button"
      onClick={() => toggleActive(r)}
      title={r.is_active ? 'Cliquer pour désactiver' : 'Cliquer pour activer'}
      className={`chip cursor-pointer transition-shadow hover:ring-2 hover:ring-amber/40 ${r.is_active ? 'chip-ok' : 'chip-muted'}`}
    >
      {r.is_active ? 'Actif' : 'Inactif'}
    </button>
  )

  const errorAlert = error && (
    <div className="alert alert-crit" role="alert">
      <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
      <p>{error}</p>
    </div>
  )

  return (
    <>
      <PageHeader
        title="Gestion Retailers"
        description="Créez les dépôts, gérez leurs accès et leur statut. Préférez la désactivation à la suppression : l’historique reste intact."
        actions={
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            + Nouveau retailer
          </button>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mb-6">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <SkeletonBlock key={i} className={`h-[148px] rounded-panel ${i === 2 ? 'col-span-2 sm:col-span-1' : ''}`} />
          ))
        ) : (
          <>
            <Kpi label="Dépôts" value={retailers.length} icon="store" sub="Comptes enregistrés" />
            <Kpi label="Actifs" value={activeCount} icon="check" tone="ok" sub="Accès ouvert" delay={60} />
            <div className="col-span-2 sm:col-span-1">
              <Kpi label="Inactifs" value={inactiveCount} icon="close" sub="Accès suspendu, historique conservé" delay={120} />
            </div>
          </>
        )}
      </div>

      <Panel className="animate-rise delay-2" title="Dépôts du réseau" description="Cliquez sur un statut pour l’activer ou le désactiver.">
        {loading && <LoadingState rows={5} />}

        {!loading && retailers.length === 0 && (
          <div className="flex flex-col items-center text-center py-10 gap-3">
            <span className="inline-flex w-12 h-12 items-center justify-center rounded-full bg-amber/10 text-amber-ink ring-1 ring-amber/30">
              <Icon name="store" className="w-6 h-6" />
            </span>
            <p className="text-sm text-ink-2">Aucun retailer</p>
          </div>
        )}

        {!loading && retailers.length > 0 && (
          <>
            {/* Mobile: cards */}
            <ul className="sm:hidden flex flex-col gap-2">
              {retailers.map((r) => (
                <li key={r.id} className="well p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 font-semibold text-ink break-words">{r.name}</span>
                    {statusButton(r)}
                  </div>
                  <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                    <dt className="type-label text-xs text-ink-3 pt-0.5">Adresse</dt>
                    <dd className="min-w-0 break-words text-ink-2">{r.address || '—'}</dd>
                    <dt className="type-label text-xs text-ink-3 pt-0.5">Téléphone</dt>
                    <dd className="tabular text-ink-2">{r.phone || '—'}</dd>
                  </dl>
                  <div className="mt-3 flex justify-end gap-2">
                    <Link
                      href={`/supplier/retailers/${r.id}/prices`}
                      aria-label={`Tarifs de ${r.name}`}
                      className="btn btn-ghost btn-sm min-h-[2.75rem]"
                    >
                      <Icon name="file" className="w-4 h-4" />
                      Tarifs
                    </Link>
                    <button type="button" onClick={() => openEditModal(r)} className="btn btn-secondary btn-sm">
                      <Icon name="edit" className="w-4 h-4" />
                      Éditer
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {/* Tablet & desktop: table */}
            <div className="hidden sm:block table-shell">
              <table className="table-pro">
                <thead>
                  <tr>
                    <th>Nom</th>
                    <th>Adresse</th>
                    <th>Téléphone</th>
                    <th className="text-center">Statut</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {retailers.map((r) => (
                    <tr key={r.id}>
                      <td className="font-medium text-ink">{r.name}</td>
                      <td>{r.address || '—'}</td>
                      <td className="tabular">{r.phone || '—'}</td>
                      <td className="text-center">{statusButton(r)}</td>
                      <td className="text-right whitespace-nowrap">
                        <Link
                          href={`/supplier/retailers/${r.id}/prices`}
                          aria-label={`Tarifs de ${r.name}`}
                          className="btn btn-ghost btn-sm"
                        >
                          <Icon name="file" className="w-4 h-4" />
                          Tarifs
                        </Link>
                        <button type="button" onClick={() => openEditModal(r)} className="btn btn-ghost btn-sm">
                          <Icon name="edit" className="w-4 h-4" />
                          Éditer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      {/* Modal Création */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Nouveau retailer"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="retailer-create-name" className="field-label">
              Nom <span className="text-crit-ink">*</span>
            </label>
            <input
              id="retailer-create-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="field"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="retailer-create-address" className="field-label">Adresse</label>
              <input
                id="retailer-create-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label htmlFor="retailer-create-phone" className="field-label">Téléphone</label>
              <input
                id="retailer-create-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="field"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              type="checkbox"
              id="is_active"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="checkbox"
            />
            <label htmlFor="is_active" className="text-sm text-ink-2">
              Retailer actif
            </label>
          </div>

          <div className="hairline" />

          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <input
                type="checkbox"
                id="create_access"
                checked={createAccess}
                onChange={(e) => setCreateAccess(e.target.checked)}
                className="checkbox"
              />
              <label htmlFor="create_access" className="text-sm font-medium text-ink">
                Créer un accès retailer maintenant
              </label>
            </div>

            {createAccess && (
              <div className="space-y-4 pl-4 border-l-2 border-amber/40">
                <div>
                  <label htmlFor="retailer-create-email" className="field-label">
                    Email <span className="text-crit-ink">*</span>
                  </label>
                  <input
                    id="retailer-create-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={createAccess}
                    className="field"
                  />
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-3">
                    <Icon name="info" className="w-3.5 h-3.5 shrink-0" />
                    Un email d&apos;invitation sera envoyé à cette adresse
                  </p>
                </div>
              </div>
            )}
          </div>

          {errorAlert}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="btn btn-secondary flex-1"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary flex-1"
            >
              {submitting ? (
                <>
                  <Spinner />
                  Création...
                </>
              ) : (
                'Créer le retailer'
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Édition */}
      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Éditer retailer"
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <div>
            <label htmlFor="retailer-edit-name" className="field-label">
              Nom <span className="text-crit-ink">*</span>
            </label>
            <input
              id="retailer-edit-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="field"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="retailer-edit-address" className="field-label">Adresse</label>
              <input
                id="retailer-edit-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label htmlFor="retailer-edit-phone" className="field-label">Téléphone</label>
              <input
                id="retailer-edit-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="field"
              />
            </div>
          </div>

          {errorAlert}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={() => setShowEditModal(false)}
              className="btn btn-secondary flex-1"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary flex-1"
            >
              {submitting ? (
                <>
                  <Spinner />
                  Mise à jour...
                </>
              ) : (
                'Mettre à jour'
              )}
            </button>
          </div>

          <div className="hairline" />

          <button
            type="button"
            onClick={() => {
              setDeletingRetailer(editingRetailer)
              setShowDeleteConfirm(true)
            }}
            className="btn btn-danger-ghost w-full"
          >
            <Icon name="trash" className="w-4 h-4" />
            Supprimer ce retailer
          </button>
        </form>
      </Modal>

      {/* Modal Confirmation Suppression */}
      <Modal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title="Confirmer la suppression"
      >
        <div className="space-y-4">
          <div className="alert alert-crit">
            <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
            <div>
              <p>
                Supprimer <strong>{deletingRetailer?.name}</strong> ? Cette action est irréversible.
              </p>
              <p className="mt-1.5 text-xs opacity-90">
                Le compte utilisateur associé sera également supprimé.
              </p>
            </div>
          </div>

          {errorAlert}

          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => { setShowDeleteConfirm(false); setError('') }}
              className="btn btn-secondary flex-1"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn btn-danger flex-1"
            >
              {deleting ? (
                <>
                  <Spinner />
                  Suppression...
                </>
              ) : (
                'Supprimer'
              )}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Success */}
      <Modal
        isOpen={showSuccess}
        onClose={() => setShowSuccess(false)}
        title="✅ Retailer créé avec succès"
      >
        <div className="space-y-4">
          <div className="alert alert-ok animate-success">
            <Icon name="check" className="w-5 h-5 shrink-0 mt-px" />
            <div className="min-w-0">
              <p className="mb-1.5">
                <strong>Retailer :</strong> {successData?.retailer?.name}
              </p>
              {successData?.access && (
                <>
                  <p className="mb-1 break-all">
                    <strong>Email :</strong> {successData.access.email}
                  </p>
                  <p className="mb-3">
                    <strong>Un email d&apos;invitation a été envoyé</strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(successData.access.email)}
                    className="btn btn-secondary btn-sm"
                  >
                    Copier email
                  </button>
                </>
              )}
            </div>
          </div>

          {successData?.access && (
            <div className="alert alert-info">
              <Icon name="info" className="w-5 h-5 shrink-0 mt-px" />
              <div>
                <p className="font-semibold text-ink">Prochaines étapes :</p>
                <ul className="mt-2 space-y-1 list-disc list-inside">
                  <li>Le retailer recevra un email avec un lien d&apos;invitation</li>
                  <li>Il pourra définir son mot de passe via ce lien</li>
                  <li>Il pourra ensuite se connecter à l&apos;application</li>
                </ul>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowSuccess(false)}
            className="btn btn-primary w-full"
          >
            Fermer
          </button>
        </div>
      </Modal>
    </>
  )
}
