import { reactive } from 'vue'
import { api } from './api.js'

export const session = reactive({ user: null, checked: false, loading: false })

export async function loadSession(force = false) {
  if (session.checked && !force) return session.user
  session.loading = true
  try {
    const data = await api('/auth/me')
    session.user = data.user
  } catch {
    session.user = null
  } finally {
    session.checked = true
    session.loading = false
  }
  return session.user
}

export async function authenticate(path, credentials) {
  const data = await api(path, { method: 'POST', body: credentials })
  session.user = data.user
  session.checked = true
  return data.user
}

export async function signOut() {
  try { await api('/auth/logout', { method: 'POST' }) } finally {
    session.user = null
    session.checked = true
  }
}
