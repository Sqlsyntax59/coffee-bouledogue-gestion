'use client'

/**
 * OfflineBanner.tsx
 * Bannière affichée quand l'utilisateur est hors ligne ou qu'il y a des opérations en attente.
 */

import Icon from '@/components/ui/Icon'

interface OfflineBannerProps {
  isOnline: boolean
  pendingCount: number
  syncing: boolean
}

export default function OfflineBanner({ isOnline, pendingCount, syncing }: OfflineBannerProps) {
  if (isOnline && pendingCount === 0) return null

  if (!isOnline) {
    return (
      <div
        className="alert alert-warn mb-4"
        role="status"
        aria-live="polite"
      >
        <Icon name="alert" className="w-5 h-5 shrink-0 mt-px" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold">Hors ligne</p>
          <p className="text-sm opacity-90 mt-0.5">
            Vos saisies seront sauvegardées localement et envoyées automatiquement au retour du réseau.
          </p>
        </div>
      </div>
    )
  }

  // En ligne mais opérations en attente (sync en cours)
  return (
    <div
      className="alert alert-info mb-4"
      role="status"
      aria-live="polite"
    >
      {syncing ? (
        <span
          className="inline-block w-5 h-5 rounded-full border-2 border-amber/30 border-t-amber animate-spin shrink-0"
          aria-hidden="true"
        />
      ) : (
        <Icon name="info" className="w-5 h-5 shrink-0 mt-px" />
      )}
      <div className="flex-1 min-w-0">
        <p className="font-semibold">
          {syncing
            ? `Synchronisation en cours…`
            : `${pendingCount} opération${pendingCount > 1 ? 's' : ''} en attente d'envoi`}
        </p>
        <p className="text-sm opacity-90 mt-0.5">
          {syncing
            ? 'Envoi de vos déclarations sauvegardées.'
            : 'Connexion rétablie — envoi automatique en cours.'}
        </p>
      </div>
    </div>
  )
}
