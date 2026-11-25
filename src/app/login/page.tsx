'use client'

import { useState, useEffect, FormEvent, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { signIn, updatePassword, requestPasswordReset } from '@/lib/auth'
import { supabase } from '@/lib/supabaseClient'
import Image from 'next/image'

type LoginMode = 'login' | 'forgot' | 'recovery'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()

  // État UI
  const [mode, setMode] = useState<LoginMode>('login')

  // Champs login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Champs forgot
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotSuccess, setForgotSuccess] = useState(false)

  // Champs recovery
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // État global
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionReady, setSessionReady] = useState(false)

  // Détection mode recovery/invite au montage
  useEffect(() => {
    const type = searchParams.get('type')
    if (type === 'recovery' || type === 'invite') {
      setMode('recovery')
      setSessionReady(true)
      return
    }

    // Hash-based flow (implicit): extract tokens and set session
    const hashParams = new URLSearchParams(window.location.hash.substring(1))
    const accessToken = hashParams.get('access_token')
    const refreshToken = hashParams.get('refresh_token')
    const tokenType = hashParams.get('type')

    if (accessToken && (tokenType === 'recovery' || tokenType === 'invite')) {
      setMode('recovery')
      // Establish session from hash tokens so updatePassword works
      const initSession = async () => {
        try {
          if (refreshToken) {
            await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
          } else {
            // No refresh token — try setSession with empty string (Supabase will refresh)
            await supabase.auth.setSession({ access_token: accessToken, refresh_token: '' })
          }
          setSessionReady(true)
        } catch (err) {
          console.error('Failed to set session from hash:', err)
          setError('Session expirée — veuillez demander une nouvelle invitation')
        }
      }
      initSession()
    }
  }, [searchParams])

  // Handler : Login classique
  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await signIn(email, password)
      // Son de succès via Web Audio API
      try {
        const ctx = new AudioContext()
        const notes = [523.25, 659.25, 783.99] // Do Mi Sol
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.type = 'sine'
          osc.frequency.value = freq
          const t = ctx.currentTime + i * 0.12
          gain.gain.setValueAtTime(0, t)
          gain.gain.linearRampToValueAtTime(0.18, t + 0.02)
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
          osc.start(t)
          osc.stop(t + 0.22)
        })
      } catch { /* silencieux si audio bloqué */ }
      await new Promise(resolve => setTimeout(resolve, 400))
      router.push('/')
    } catch (err: any) {
      const msg = err.message || 'Échec de la connexion'
      if (msg.includes('Invalid login credentials')) {
        setError('Email ou mot de passe incorrect')
      } else {
        setError(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  // Handler : Forgot password
  async function handleForgotPassword(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await requestPasswordReset(forgotEmail)
      setForgotSuccess(true)
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l\'envoi de l\'email')
    } finally {
      setLoading(false)
    }
  }

  // Handler : Reset password
  async function handlePasswordReset(e: FormEvent) {
    e.preventDefault()
    setError('')

    if (newPassword !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas')
      return
    }

    if (newPassword.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères')
      return
    }

    setLoading(true)
    try {
      await updatePassword(newPassword)
      alert('Mot de passe modifié avec succès !')
      setMode('login')
      setNewPassword('')
      setConfirmPassword('')
      // Nettoyer le hash de l'URL
      window.history.replaceState({}, '', '/login')
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la modification du mot de passe')
    } finally {
      setLoading(false)
    }
  }


  const title = mode === 'login' ? 'Connexion' : mode === 'forgot' ? 'Mot de passe oublié' : 'Nouveau mot de passe'

  return (
    <AuthFrame title={title}>
      {/* Mode: LOGIN */}
      {mode === 'login' && (
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="field-label">Email</label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="field"
            />
          </div>
          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor="login-password" className="field-label">Mot de passe</label>
              <button type="button" onClick={() => setMode('forgot')} className="link text-[13px]">
                Mot de passe oublié ?
              </button>
            </div>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="field"
            />
          </div>

          {error && (
            <div className="alert alert-crit" role="alert">
              <p>{error}</p>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn btn-primary w-full h-12 text-[15px]">
            {loading ? (
              <>
                <Spinner />
                Connexion...
              </>
            ) : (
              'Se connecter'
            )}
          </button>
        </form>
      )}

      {/* Mode: FORGOT PASSWORD */}
      {mode === 'forgot' && !forgotSuccess && (
        <form onSubmit={handleForgotPassword} className="space-y-4">
          <p className="text-sm text-ink-2">
            Entrez votre email et nous vous enverrons un lien pour réinitialiser votre mot de passe.
          </p>
          <div>
            <label htmlFor="forgot-email" className="field-label">Email</label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              required
              className="field"
              placeholder="votre@email.com"
            />
          </div>

          {error && (
            <div className="alert alert-crit" role="alert">
              <p>{error}</p>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn btn-primary w-full h-12 text-[15px]">
            {loading ? 'Envoi...' : 'Envoyer le lien'}
          </button>

          <button type="button" onClick={() => setMode('login')} className="btn btn-ghost w-full">
            ← Retour à la connexion
          </button>
        </form>
      )}

      {/* Mode: FORGOT SUCCESS */}
      {mode === 'forgot' && forgotSuccess && (
        <div className="space-y-4">
          <div className="alert alert-ok" role="status">
            <p>✓ Email envoyé avec succès ! Vérifiez votre boîte de réception.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setMode('login')
              setForgotSuccess(false)
              setForgotEmail('')
            }}
            className="btn btn-ghost w-full"
          >
            ← Retour à la connexion
          </button>
        </div>
      )}

      {/* Mode: RECOVERY (Reset Password) */}
      {mode === 'recovery' && (
        <form onSubmit={handlePasswordReset} className="space-y-4">
          <p className="text-sm text-ink-2">Choisissez un nouveau mot de passe pour votre compte</p>
          <div>
            <label htmlFor="new-password" className="field-label">Nouveau mot de passe</label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={6}
              className="field"
              placeholder="Au moins 6 caractères"
            />
          </div>
          <div>
            <label htmlFor="confirm-password" className="field-label">Confirmer le mot de passe</label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={6}
              className="field"
              placeholder="Retapez le mot de passe"
            />
          </div>

          {error && (
            <div className="alert alert-crit" role="alert">
              <p>{error}</p>
            </div>
          )}

          <button type="submit" disabled={loading || !sessionReady} className="btn btn-primary w-full h-12 text-[15px]">
            {!sessionReady ? (
              <>
                <Spinner />
                Préparation...
              </>
            ) : loading ? (
              <>
                <Spinner />
                Enregistrement...
              </>
            ) : (
              'Définir le mot de passe'
            )}
          </button>
        </form>
      )}
    </AuthFrame>
  )
}

function Spinner() {
  return <span className="inline-block w-4 h-4 rounded-full border-2 border-amber-on/30 border-t-amber-on animate-spin" aria-hidden="true" />
}

/** Login frame: one orchestrated entrance (logo light-up, then the glass card). */
function AuthFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen flex items-center justify-center px-4 py-10 overflow-hidden">
      {/* Identity watermark: the BouleDogue mascot, ghosted behind the glass */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <Image src="/boule.png" alt="" width={900} height={900} className="w-[130vmin] max-w-none opacity-[0.035] grayscale" />
      </div>

      <div className="relative w-full max-w-[420px]">
        <div className="flex flex-col items-center mb-6 animate-rise">
          <span className="relative">
            <span aria-hidden="true" className="absolute -inset-6 rounded-full bg-amber/25 blur-2xl" />
            <Image src="/boule.png" alt="Logo Coffee BouleDogue CBD" width={320} height={320} priority className="relative w-36 h-36 sm:w-44 sm:h-44 drop-shadow-[0_12px_30px_rgba(0,0,0,0.6)]" />
          </span>
          <p className="mt-4 type-display text-[22px] text-ink">Coffee BouleDogue</p>
          <p className="type-label text-[13px] text-ink-3">Supervision des dépôts</p>
        </div>

        <div className="glass backdrop-blur-xl p-6 sm:p-8 animate-rise delay-2" data-glow="">
          <span aria-hidden="true" className="absolute top-0 left-10 right-10 h-px bg-gradient-to-r from-transparent via-amber to-transparent" />
          <h1 className="type-display text-[26px] text-ink mb-6">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center" role="status">
          <div className="w-full max-w-[420px] px-4 space-y-3">
            <div className="skeleton h-40 w-40 mx-auto rounded-full" />
            <div className="skeleton h-72 rounded-panel" />
            <span className="sr-only">Chargement...</span>
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  )
}
