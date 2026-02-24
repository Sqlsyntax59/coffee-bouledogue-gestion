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
  const [rememberMe, setRememberMe] = useState(false)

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
      await signIn(email, password, rememberMe)
      // Petite pause pour laisser Supabase persister la session
      await new Promise(resolve => setTimeout(resolve, 100))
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

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="max-w-md w-full mx-4">
        <div className="bg-white/95 backdrop-blur-sm p-8 rounded-2xl shadow-2xl shadow-violet-500/20 border border-violet-200/30">
          {/* Logo */}
          <div className="flex justify-center mb-6">
            <Image
              src="/boule.png"
              alt="Logo"
              width={320}
              height={320}
              className="w-48 h-48 sm:w-64 sm:h-64"
            />
          </div>

          {/* Titre dynamique */}
          <h1 className="text-2xl font-bold text-center mb-6 text-gray-800">
            {mode === 'login' && 'Connexion'}
            {mode === 'forgot' && 'Mot de passe oublié'}
            {mode === 'recovery' && 'Nouveau mot de passe'}
          </h1>

          {/* Mode: LOGIN */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5 text-gray-700">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent transition-all"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5 text-gray-700">Mot de passe</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent transition-all"
                />
              </div>

              {/* Remember me */}
              <div className="flex items-center justify-between">
                <label className="flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 text-violet-400 border-gray-300 rounded focus:ring-violet-500"
                  />
                  <span className="ml-2 text-sm text-gray-700">Se souvenir de moi</span>
                </label>

                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-sm text-violet-400 hover:text-violet-300 hover:underline"
                >
                  Mot de passe oublié ?
                </button>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-red-700 text-sm">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-violet-600 text-white py-3 rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center font-medium shadow-lg shadow-violet-500/30 transition-all"
              >
                {loading ? (
                  <>
                    <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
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
              <p className="text-sm text-gray-600 mb-4">
                Entrez votre email et nous vous enverrons un lien pour réinitialiser votre mot de passe.
              </p>
              <div>
                <label className="block text-sm font-medium mb-1.5 text-gray-700">Email</label>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  required
                  className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent transition-all"
                  placeholder="votre@email.com"
                />
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-red-700 text-sm">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-violet-600 text-white py-3 rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center font-medium shadow-lg shadow-violet-500/30 transition-all"
              >
                {loading ? 'Envoi...' : 'Envoyer le lien'}
              </button>

              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-sm text-gray-600 hover:text-gray-800"
              >
                ← Retour à la connexion
              </button>
            </form>
          )}

          {/* Mode: FORGOT SUCCESS */}
          {mode === 'forgot' && forgotSuccess && (
            <div className="space-y-4">
              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <p className="text-green-700 text-sm">
                  ✓ Email envoyé avec succès ! Vérifiez votre boîte de réception.
                </p>
              </div>
              <button
                onClick={() => {
                  setMode('login')
                  setForgotSuccess(false)
                  setForgotEmail('')
                }}
                className="w-full text-sm text-gray-600 hover:text-gray-800"
              >
                ← Retour à la connexion
              </button>
            </div>
          )}

          {/* Mode: RECOVERY (Reset Password) */}
          {mode === 'recovery' && (
            <form onSubmit={handlePasswordReset} className="space-y-4">
              <p className="text-sm text-gray-600 mb-4">
                Choisissez un nouveau mot de passe pour votre compte
              </p>
              <div>
                <label className="block text-sm font-medium mb-1.5 text-gray-700">Nouveau mot de passe</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent transition-all"
                  placeholder="Au moins 6 caractères"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5 text-gray-700">Confirmer le mot de passe</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full border border-gray-300 px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent transition-all"
                  placeholder="Retapez le mot de passe"
                />
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-red-700 text-sm">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !sessionReady}
                className="w-full bg-violet-600 text-white py-3 rounded-lg hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center font-medium shadow-lg shadow-violet-500/30 transition-all"
              >
                {!sessionReady ? (
                  <>
                    <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Préparation...
                  </>
                ) : loading ? (
                  <>
                    <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Enregistrement...
                  </>
                ) : (
                  'Définir le mot de passe'
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="max-w-md w-full mx-4">
          <div className="bg-white/95 backdrop-blur-sm p-8 rounded-2xl shadow-2xl shadow-violet-500/20 border border-violet-200/30">
            <div className="flex justify-center mb-6">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
            <p className="text-center text-gray-600">Chargement...</p>
          </div>
        </div>
      </div>
    }>
      <LoginForm />
    </Suspense>
  )
}
