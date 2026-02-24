'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import AuthGuard from '@/components/AuthGuard'
import NavSupplier from '@/components/NavSupplier'
import Modal from '@/components/Modal'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

export default function RetailersPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <RetailersContent />
    </AuthGuard>
  )
}

function RetailersContent() {
  const router = useRouter()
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

  async function handleLogout() {
    await signOut()
    router.push('/login')
  }

  return (
    <div className="min-h-screen p-4">
      <div className="max-w-5xl mx-auto bg-white/95 backdrop-blur-sm p-6 rounded-xl shadow-lg">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Gestion Retailers</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-violet-400 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <NavSupplier />

        <div className="mb-6">
          <button
            onClick={openCreateModal}
            className="bg-violet-600 text-white px-4 py-2 rounded-lg hover:bg-violet-700 transition-colors"
          >
            + Nouveau retailer
          </button>
        </div>

        {loading && (
          <div className="text-center py-8">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-violet-500"></div>
            <p className="text-sm text-gray-400 mt-2">Chargement...</p>
          </div>
        )}

        {!loading && retailers.length === 0 && (
          <p className="text-gray-600">Aucun retailer</p>
        )}

        {!loading && retailers.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-bd-card text-white border-b">
                <tr>
                  <th className="text-left p-3 text-sm font-semibold">Nom</th>
                  <th className="text-left p-3 text-sm font-semibold">Adresse</th>
                  <th className="text-left p-3 text-sm font-semibold">Téléphone</th>
                  <th className="text-center p-3 text-sm font-semibold">Statut</th>
                  <th className="text-center p-3 text-sm font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {retailers.map((r) => (
                  <tr key={r.id} className="border-b hover:bg-gray-50">
                    <td className="p-3 text-sm font-medium">{r.name}</td>
                    <td className="p-3 text-sm text-gray-600">{r.address || '—'}</td>
                    <td className="p-3 text-sm text-gray-600">{r.phone || '—'}</td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => toggleActive(r)}
                        className={`inline-block px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                          r.is_active
                            ? 'bg-green-100 text-green-800 hover:bg-green-200'
                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        {r.is_active ? 'Actif' : 'Inactif'}
                      </button>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => openEditModal(r)}
                        className="text-sm text-violet-400 hover:underline"
                      >
                        Éditer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Création */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Nouveau retailer"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5 text-gray-700">
              Nom <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5 text-gray-700">Adresse</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5 text-gray-700">Téléphone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="is_active"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 text-violet-600"
            />
            <label htmlFor="is_active" className="text-sm text-gray-700">
              Retailer actif
            </label>
          </div>

          <div className="border-t pt-4">
            <div className="flex items-center gap-2 mb-4">
              <input
                type="checkbox"
                id="create_access"
                checked={createAccess}
                onChange={(e) => setCreateAccess(e.target.checked)}
                className="w-4 h-4 text-violet-600"
              />
              <label htmlFor="create_access" className="text-sm font-medium text-gray-700">
                Créer un accès retailer maintenant
              </label>
            </div>

            {createAccess && (
              <div className="space-y-4 pl-6 border-l-2 border-violet-200">
                <div>
                  <label className="block text-sm font-medium mb-1.5 text-gray-700">
                    Email <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={createAccess}
                    className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent"
                  />
                  <p className="text-xs text-gray-600 mt-1.5">
                    📧 Un email d'invitation sera envoyé à cette adresse
                  </p>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <p className="text-red-700 text-sm">{error}</p>
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
            >
              {submitting ? (
                <>
                  <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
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
            <label className="block text-sm font-medium mb-1.5 text-gray-700">
              Nom <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5 text-gray-700">Adresse</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5 text-gray-700">Téléphone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <p className="text-red-700 text-sm">{error}</p>
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowEditModal(false)}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
            >
              {submitting ? (
                <>
                  <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                  Mise à jour...
                </>
              ) : (
                'Mettre à jour'
              )}
            </button>
          </div>

          <div className="border-t pt-4 mt-4">
            <button
              type="button"
              onClick={() => {
                setDeletingRetailer(editingRetailer)
                setShowDeleteConfirm(true)
              }}
              className="w-full px-4 py-2 text-sm text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
            >
              Supprimer ce retailer
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmation Suppression */}
      <Modal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title="Confirmer la suppression"
      >
        <div className="space-y-4">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-sm text-red-800">
              Supprimer <strong>{deletingRetailer?.name}</strong> ? Cette action est irréversible.
            </p>
            <p className="text-xs text-red-600 mt-2">
              Le compte utilisateur associé sera également supprimé.
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <p className="text-red-700 text-sm">{error}</p>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={() => { setShowDeleteConfirm(false); setError('') }}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
            >
              Annuler
            </button>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 flex items-center justify-center"
            >
              {deleting ? (
                <>
                  <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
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
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <p className="text-sm text-green-800 mb-2">
              <strong>Retailer :</strong> {successData?.retailer?.name}
            </p>
            {successData?.access && (
              <>
                <p className="text-sm text-green-800 mb-1">
                  <strong>Email :</strong> {successData.access.email}
                </p>
                <p className="text-sm text-green-800 mb-3">
                  📧 <strong>Un email d'invitation a été envoyé</strong>
                </p>
                <button
                  onClick={() => copyToClipboard(successData.access.email)}
                  className="text-xs px-3 py-1 bg-white border border-green-300 text-green-700 rounded hover:bg-green-50"
                >
                  Copier email
                </button>
              </>
            )}
          </div>

          {successData?.access && (
            <div className="bg-violet-50 border border-violet-200 rounded-lg p-3">
              <p className="text-sm text-violet-800">
                ℹ️ <strong>Prochaines étapes :</strong>
              </p>
              <ul className="text-sm text-violet-800 mt-2 space-y-1 list-disc list-inside">
                <li>Le retailer recevra un email avec un lien d'invitation</li>
                <li>Il pourra définir son mot de passe via ce lien</li>
                <li>Il pourra ensuite se connecter à l'application</li>
              </ul>
            </div>
          )}

          <button
            onClick={() => setShowSuccess(false)}
            className="w-full px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700"
          >
            Fermer
          </button>
        </div>
      </Modal>
    </div>
  )
}
