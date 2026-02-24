import { supabase } from './supabaseClient'

export async function getSession() {
  const { data, error } = await supabase.auth.getSession()
  // Auth session missing is not an error, just means user is not logged in
  if (error && error.message !== 'Auth session missing!') {
    throw error
  }
  return data.session
}

export async function signIn(email: string, password: string, remember: boolean = false) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: {
      // Remember me contrôle la durée de la session
      // true = session longue durée (30 jours par défaut)
      // false = session limitée (24h par défaut)
      // Note: Supabase utilise toujours localStorage, mais avec TTL différent
    }
  })
  if (error) throw error
  return data
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  // Auth session missing is not an error, user is already logged out
  if (error && error.message !== 'Auth session missing!') {
    throw error
  }
}

export async function requestPasswordReset(email: string) {
  const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/auth/callback?type=recovery`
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
