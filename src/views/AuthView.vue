<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Eye, EyeOff, FlaskConical, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-vue-next'
import BrandMark from '../components/BrandMark.vue'
import GoogleSignInButton from '../components/GoogleSignInButton.vue'
import { api } from '../lib/api.js'
import { googleAuth, googleSignIn, googleSignOut } from '../lib/googleAuth.js'
import { authenticate, loadSession, session } from '../lib/session.js'
import { notify } from '../lib/toast.js'

const route = useRoute()
const router = useRouter()
const isRegister = computed(() => route.name === 'register')
const form = reactive({ name: '', email: '', institution: '', otherInstitution: '', password: '', confirm: '' })
const institutions = ref([])
const overview = ref(null)
const showPassword = ref(false)
const submitting = ref(false)
const error = ref('')
const fieldErrors = ref({})

const passwordScore = computed(() => [form.password.length >= 8, /[A-Z]/.test(form.password), /[a-z]/.test(form.password), /\d/.test(form.password)].filter(Boolean).length)
const institutionValue = computed(() => form.institution === 'Other institution' ? form.otherInstitution.trim() : form.institution)

watch(isRegister, () => { error.value = ''; fieldErrors.value = {}; form.password = ''; form.confirm = '' })
onMounted(async () => {
  try {
    const [catalog, stats] = await Promise.all([api('/public/proposals'), api('/public/overview'), loadSession()])
    institutions.value = catalog.institutions
    overview.value = stats
  } catch { /* Authentication remains available if public metrics are unavailable. */ }
})

function fillDemo(role) {
  form.email = role === 'admin' ? 'admin@minsu.edu.ph' : 'researcher@minsu.edu.ph'
  form.password = role === 'admin' ? 'CMIadmin2026!' : 'Research2026!'
  error.value = ''
}

async function connectGoogle() {
  error.value = ''
  try {
    await googleSignIn()
  } catch (err) {
    error.value = err?.message || 'Unable to connect Google Sheets.'
  }
}

async function submit() {
  error.value = ''
  fieldErrors.value = {}
  if (isRegister.value && form.password !== form.confirm) {
    fieldErrors.value = { confirm: 'Passwords do not match.' }
    return
  }
  submitting.value = true
  try {
    const result = await authenticate(isRegister.value ? '/auth/register' : '/auth/login', isRegister.value ? {
      name: form.name, email: form.email, institution: institutionValue.value, password: form.password,
    } : { email: form.email, password: form.password })
    if (isRegister.value && result?.sheetSynced === false) {
      notify('Account created in portal session only — connect Google Sheets or configure a Service Account to save to the Credentials sheet.', 'error', 7500)
    }
    const requested = String(route.query.redirect || '')
    await router.replace(requested.startsWith('/portal') ? requested : '/portal/overview')
  } catch (requestError) {
    error.value = requestError.message
    fieldErrors.value = requestError.fields || {}
  } finally { submitting.value = false }
}
</script>

<template>
  <div class="auth-page">
    <aside class="auth-story">
      <div class="auth-story-top"><RouterLink to="/"><BrandMark light /></RouterLink><RouterLink to="/" class="auth-back"></RouterLink></div>
      <div class="auth-story-content">
        <span class="eyebrow">RESEARCH, BETTER COORDINATED</span>
        <h1>Your work belongs<br>in the <em>bigger picture.</em></h1>
        <p>Join a shared regional space where proposals become visible, review becomes accountable, and results stay connected to MIMAROPA’s priorities.</p>
        <div class="auth-benefits"><span><CheckCircle2 /> Submit and monitor your own proposals</span><span><CheckCircle2 /> Connect work to strategic objectives</span><span><CheckCircle2 /> Keep institutional records in one place</span></div>
      </div>
      <div class="auth-story-card"><div><FlaskConical :size="23" /><span>Current consortium portfolio</span></div><dl><div><dt>{{ overview?.proposals ?? '49' }}</dt><dd>Proposals</dd></div><div><dt>{{ overview?.researchers ?? '32' }}</dt><dd>Researchers</dd></div><div><dt>{{ overview?.institutions ?? '11' }}</dt><dd>Institutions</dd></div></dl></div>
      <svg class="auth-rings" viewBox="0 0 500 500" aria-hidden="true"><circle cx="250" cy="250" r="210"/><circle cx="250" cy="250" r="155"/><circle cx="250" cy="250" r="98"/><path d="M52 176c118 5 156 165 274 154s98-128 159-165"/></svg>
    </aside>

    <main class="auth-main">
      <div class="auth-mobile-brand"><RouterLink to="/"><BrandMark /></RouterLink><RouterLink to="/"><ArrowLeft :size="17" /> Home</RouterLink></div>
      <div class="auth-form-wrap">
        <div class="auth-heading"><span class="eyebrow">{{ isRegister ? 'RESEARCHER REGISTRATION' : 'SECURE PORTAL ACCESS' }}</span><h2>{{ isRegister ? 'Create your account' : 'Welcome back' }}</h2><p>{{ isRegister ? 'Start submitting and tracking your research proposals.' : 'Sign in to continue to your research workspace.' }}</p></div>

        <form class="auth-form" novalidate @submit.prevent="submit">
          <div v-if="isRegister" class="field-group"><label for="name">Full name</label><div class="input-with-icon"><UserRound :size="18" /><input id="name" v-model.trim="form.name" autocomplete="name" placeholder="Dr. Juan Dela Cruz" required /></div><small v-if="fieldErrors.name" class="field-error">{{ fieldErrors.name }}</small></div>
          <div class="field-group"><label for="email">Email address</label><div class="input-with-icon"><Mail :size="18" /><input id="email" v-model.trim="form.email" type="email" autocomplete="email" placeholder="you@institution.edu.ph" required /></div><small v-if="fieldErrors.email" class="field-error">{{ fieldErrors.email }}</small></div>
          <template v-if="isRegister">
            <div class="field-group"><label for="institution">Institution</label><select id="institution" v-model="form.institution" required><option value="" disabled>Select your institution</option><option v-for="item in institutions" :key="item">{{ item }}</option><option>Other institution</option></select></div>
            <div v-if="form.institution === 'Other institution'" class="field-group"><label for="other-institution">Institution name</label><input id="other-institution" v-model.trim="form.otherInstitution" placeholder="Enter your institution" required /></div>
          </template>
          <div class="field-group"><div class="field-label-row"><label for="password">Password</label><span v-if="!isRegister">Case-sensitive</span></div><div class="input-with-icon password-input"><LockKeyhole :size="18" /><input id="password" v-model="form.password" :type="showPassword ? 'text' : 'password'" :autocomplete="isRegister ? 'new-password' : 'current-password'" :placeholder="isRegister ? 'Create a strong password' : 'Enter your password'" required /><button type="button" :aria-label="showPassword ? 'Hide password' : 'Show password'" @click="showPassword = !showPassword"><EyeOff v-if="showPassword" :size="18" /><Eye v-else :size="18" /></button></div><div v-if="isRegister && form.password" class="password-strength"><div><i v-for="n in 4" :key="n" :class="{ active: passwordScore >= n }"></i></div><span>{{ ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'][passwordScore] }}</span></div><small v-if="isRegister">At least 8 characters, with uppercase, lowercase, and a number.</small><small v-if="fieldErrors.password" class="field-error">{{ fieldErrors.password }}</small></div>
          <div v-if="isRegister" class="field-group"><label for="confirm">Confirm password</label><div class="input-with-icon"><LockKeyhole :size="18" /><input id="confirm" v-model="form.confirm" :type="showPassword ? 'text' : 'password'" autocomplete="new-password" placeholder="Repeat your password" required /><Check v-if="form.confirm && form.confirm === form.password" class="confirm-check" :size="18" /></div><small v-if="fieldErrors.confirm" class="field-error">{{ fieldErrors.confirm }}</small></div>

          <div v-if="error" class="form-error" role="alert">{{ error }}</div>
          <button class="button button-primary auth-submit" type="submit" :disabled="submitting || (isRegister && (!form.name || !form.email || !institutionValue || !form.password || !form.confirm))"><span v-if="submitting" class="spinner"></span>{{ submitting ? 'Please wait…' : (isRegister ? 'Create researcher account' : 'Sign in to portal') }}<ArrowRight v-if="!submitting" :size="17" /></button>
        </form>

        <div v-if="!isRegister" class="demo-access"><div><span>Test Account</span><i></i></div><p>Explore either role with the seeded local accounts.</p><div class="demo-buttons"><button @click="fillDemo('admin')"><ShieldCheck :size="17" /><span><strong>Administrator</strong><small>Full CMI management</small></span></button><button @click="fillDemo('researcher')"><FlaskConical :size="17" /><span><strong>Researcher</strong><small>Submission workspace</small></span></button></div></div>
        <div class="demo-access" style="margin-top: 14px;">
          <div><span>Google Sheets Write Access</span><i></i></div>
          <p v-if="session.sheetWrite?.mode === 'service-account'">Server Service Account active — changes sync automatically to Google Sheets without Google sign-in.</p>
          <p v-else-if="session.sheetWrite?.mode === 'apps-script'">Apps Script bridge active — changes sync automatically to Google Sheets without Google sign-in.</p>
          <template v-else>
            <p v-if="googleAuth.connected">Connected as <strong>{{ googleAuth.email }}</strong> — changes save to your Google Sheets workbook.</p>
            <p v-else>Connect your Google account to save new registrations and portal edits directly to Google Sheets.</p>
            <GoogleSignInButton v-if="!googleAuth.connected" :label="googleAuth.loading ? 'Connecting…' : 'Sign in with Google'" :disabled="googleAuth.loading" @click="connectGoogle" />
            <button v-else type="button" class="button button-secondary button-small" style="width: 100%;" @click="googleSignOut">Disconnect Google Sheets</button>
          </template>
        </div>
        <p class="auth-switch">{{ isRegister ? 'Already have an account?' : 'New to the research portal?' }} <RouterLink :to="isRegister ? '/login' : '/register'">{{ isRegister ? 'Sign in' : 'Create a researcher account' }} <ArrowRight :size="14" /></RouterLink></p>
        
      </div>
    </main>
  </div>
</template>
