'use client'

import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="fr">
      <body style={{ margin: 0, minHeight: '100vh', background: '#06090D', color: '#F1F3F5', fontFamily: 'system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ padding: '2rem', textAlign: 'center', borderRadius: 20, border: '1px solid rgba(102,113,125,0.35)', background: 'linear-gradient(180deg, rgba(24,33,43,0.7), rgba(13,20,28,0.85))' }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>Une erreur est survenue</h2>
          <p style={{ color: '#B8C0C9', fontSize: 14 }}>La page n’a pas pu s’afficher. Réessayez ; si le problème persiste, rechargez l’application.</p>
          <button
            onClick={() => reset()}
            style={{ marginTop: '1rem', padding: '0.65rem 1.2rem', borderRadius: 10, border: 0, fontWeight: 600, color: '#06090D', background: 'linear-gradient(180deg, #FFB347, #FF8A00)', cursor: 'pointer' }}
          >
            Réessayer
          </button>
        </div>
      </body>
    </html>
  )
}
