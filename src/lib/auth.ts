import { supabase } from './supabaseClient'

export async function getSession() {
  const { data, error } = await supabase.auth.getUser()
  if (error && error.message !== 'Auth session missing!' && (error as any).status !== 401) {
    throw error
  }
  return data.user ? { user: data.user } : null
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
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
