<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { Building2, CheckCircle2, FlaskConical, KeyRound, LockKeyhole, Mail, Save, ShieldCheck, UserRound } from 'lucide-vue-next'
import { api, formatDateTime, notifySheetResult } from '../lib/api.js'
import { session } from '../lib/session.js'
import { notify } from '../lib/toast.js'

const isAdmin = computed(() => session.user?.role === 'admin')
const profile = ref(null)
const loading = ref(!isAdmin.value)
const profileForm = reactive({ degree: '', specialization: '' })
const password = reactive({ current_password: '', new_password: '', confirm: '' })
const savingProfile = ref(false)
const savingPassword = ref(false)
const profileError = ref('')
const passwordError = ref('')
const initials = computed(() => session.user?.name?.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase())

onMounted(async () => {
  if (isAdmin.value) return
  try {
    const data = await api('/me/overview')
    profile.value = data.profile
    profileForm.degree = data.profile?.degree || ''
    profileForm.specialization = data.profile?.specialization || ''
  } catch (error) { profileError.value = error.message } finally { loading.value = false }
})
async function saveProfile() {
  savingProfile.value = true; profileError.value = ''
  try {
    const result = await api('/me/profile', { method: 'PATCH', body: { ...profileForm } })
    profile.value = result.profile
    notifySheetResult(notify, result, 'Your researcher profile was saved to Google Sheets.', 'Your researcher profile was updated.')
  } catch (error) { profileError.value = error.message } finally { savingProfile.value = false }
}
async function changePassword() {
  passwordError.value = ''
  if (password.new_password !== password.confirm) { passwordError.value = 'New passwords do not match.'; return }
  savingPassword.value = true
  try {
    const result = await api('/auth/change-password', { method: 'POST', body: { current_password: password.current_password, new_password: password.new_password } })
    password.current_password = ''; password.new_password = ''; password.confirm = ''
    notifySheetResult(notify, result, 'Password updated in Credentials sheet.', 'Password updated.')
  } catch (error) { passwordError.value = error.message } finally { savingPassword.value = false }
}
</script>

<template>
  <div class="records-page profile-page"><section class="records-intro"><div><span class="eyebrow">ACCOUNT & SECURITY</span><h2>My profile</h2><p>Review your account identity, maintain researcher details, and manage your password.</p></div><span class="plan-badge"><ShieldCheck :size="17" /> Authenticated account</span></section>
    <section class="profile-account-card"><span class="profile-avatar-large">{{ initials }}</span><div><span class="role-badge" :class="session.user.role"><ShieldCheck v-if="isAdmin" :size="14" /><FlaskConical v-else :size="14" />{{ isAdmin ? 'Administrator' : 'Researcher' }}</span><h3>{{ session.user.name }}</h3><p>{{ session.user.email }}</p></div><dl><div><dt><Building2 :size="15" /> Institution</dt><dd>{{ session.user.institution }}</dd></div><div><dt><CheckCircle2 :size="15" /> Account created</dt><dd>{{ formatDateTime(session.user.createdAt) }}</dd></div></dl></section>
    <section class="profile-grid"><article v-if="!isAdmin" class="panel profile-form-panel"><header class="panel-heading"><div><span class="eyebrow">DIRECTORY PROFILE</span><h3>Researcher information</h3></div><UserRound :size="20" /></header><div v-if="loading" class="page-loading compact"><span class="spinner dark"></span></div><form v-else class="simple-form" @submit.prevent="saveProfile"><div v-if="profileError" class="form-error">{{ profileError }}</div><dl class="profile-id-list"><div><dt>Researcher ID</dt><dd>{{ profile?.id || 'Not linked' }}</dd></div><div><dt>Contact email</dt><dd>{{ session.user.email }}</dd></div></dl><label class="field-group full-field"><span>Highest degree</span><select v-model="profileForm.degree"><option value="">Not recorded</option><option>Ph.D.</option><option>MSc</option><option>MA</option><option>MD</option><option>Bachelor’s degree</option></select></label><label class="field-group full-field"><span>Research specialization</span><textarea v-model.trim="profileForm.specialization" rows="4" placeholder="Describe your research areas, technical expertise, or academic focus"></textarea></label><button class="button button-primary" :disabled="savingProfile"><Save :size="16" />{{ savingProfile ? 'Saving…' : 'Save researcher profile' }}</button></form></article>
      <article class="panel profile-form-panel"><header class="panel-heading"><div><span class="eyebrow">ACCOUNT SECURITY</span><h3>Change password</h3></div><KeyRound :size="20" /></header><form class="simple-form" @submit.prevent="changePassword"><div v-if="passwordError" class="form-error">{{ passwordError }}</div><label class="field-group full-field"><span>Current password</span><input v-model="password.current_password" type="password" autocomplete="current-password" required /></label><label class="field-group full-field"><span>New password</span><input v-model="password.new_password" type="password" autocomplete="new-password" required /><small>At least 8 characters with uppercase, lowercase, and a number.</small></label><label class="field-group full-field"><span>Confirm new password</span><input v-model="password.confirm" type="password" autocomplete="new-password" required /></label><button class="button button-primary" :disabled="savingPassword || !password.current_password || !password.new_password || !password.confirm"><LockKeyhole :size="16" />{{ savingPassword ? 'Updating…' : 'Update password' }}</button><p class="form-help"><ShieldCheck :size="16" /> Your current password is verified before the new hash is stored. Existing sessions are revoked for your security.</p></form></article>
    </section>
  </div>
</template>
