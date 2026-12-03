import { reactive } from 'vue'
import { initializeApp, getApps, getApp } from 'firebase/app'
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged } from 'firebase/auth'
import firebaseConfig from '../../firebase-applet-config.json'

const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
const auth = getAuth(app)

const provider = new GoogleAuthProvider()
provider.addScope('https://www.googleapis.com/auth/spreadsheets')
provider.setCustomParameters({ prompt: 'consent' })

let isSigningIn = false
// Access token is cached strictly in memory (never localStorage or sessionStorage).
let cachedAccessToken = null
let initialized = false

export const googleAuth = reactive({
  connected: false,
  email: '',
  name: '',
  loading: false,
  error: '',
})

export function initGoogleAuth() {
  if (initialized) return
  initialized = true
  onAuthStateChanged(auth, user => {
    if (user && cachedAccessToken) {
      googleAuth.connected = true
      googleAuth.email = user.email || ''
      googleAuth.name = user.displayName || ''
    } else if (!isSigningIn) {
      cachedAccessToken = null
      googleAuth.connected = false
      googleAuth.email = user?.email || ''
      googleAuth.name = user?.displayName || ''
    }
  })
}

export async function googleSignIn() {
  googleAuth.loading = true
  googleAuth.error = ''
  try {
    isSigningIn = true
    const result = await signInWithPopup(auth, provider)
    const credential = GoogleAuthProvider.credentialFromResult(result)
    if (!credential?.accessToken) {
      throw new Error('Google Sheets access token was not returned.')
    }
    cachedAccessToken = credential.accessToken
    googleAuth.connected = true
    googleAuth.email = result.user.email || ''
    googleAuth.name = result.user.displayName || ''
    return { user: result.user, accessToken: cachedAccessToken }
  } catch (error) {
    googleAuth.error = error?.message || 'Unable to connect Google Sheets.'
    throw error
  } finally {
    isSigningIn = false
    googleAuth.loading = false
  }
}

export function getGoogleAccessToken() {
  return cachedAccessToken
}

export function clearGoogleAccessToken() {
  cachedAccessToken = null
  googleAuth.connected = false
}

export async function googleSignOut() {
  await auth.signOut()
  cachedAccessToken = null
  googleAuth.connected = false
  googleAuth.email = ''
  googleAuth.name = ''
}
