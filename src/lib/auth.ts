import { createClient } from '@supabase/supabase-js'
import { supabase } from './supabaseClient'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

/**
 * Crée un client Supabase avec la stratégie de stockage appropriée
 * @param remember - true = localStorage (persistant), false = sessionStorage (temporaire)
 */
function getAuthClient(remember: boolean = false) {
  if (remember) {
    // localStorage (défaut Supabase) - session persistante
    return supabase
  }

  // sessionStorage - session limitée à l'onglet
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      storage: typeof window !== 'undefined' ? window.sessionStorage : undefined,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true
    }
  })
}

export async function getSession() {
  // Essayer d'abord localStorage (remember me)
  const { data: localData } = await supabase.auth.getSession()
  if (localData.session) return localData.session

  // Sinon essayer sessionStorage
  const sessionClient = getAuthClient(false)
  const { data: sessionData } = await sessionClient.auth.getSession()
  return sessionData.session
}

export async function signIn(email: string, password: string, remember: boolean = false) {
  const client = getAuthClient(remember)
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function signOut() {
  // Sign out des deux storages
  await supabase.auth.signOut()
  const sessionClient = getAuthClient(false)
  await sessionClient.auth.signOut()
}

export async function requestPasswordReset(email: string) {
  const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/login`
  })
  if (error) throw error
  return data
}

export async function updatePassword(newPassword: string) {
  const { data, error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) throw error
  return data
}

export async function fetchMyProfile() {
  const session = await getSession()
  if (!session) return null

  const { data, error } = await supabase
    .from('profiles')
    .select('role, retailer_id')
    .eq('user_id', session.user.id)
    .single()

  if (error) throw error
  return data
}
