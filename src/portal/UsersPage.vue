<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { CheckCircle2, KeyRound, Pencil, Plus, Search, ShieldCheck, Trash2, UserCheck, UserRound, Users, X } from 'lucide-vue-next'
import ModalDialog from '../components/ModalDialog.vue'
import StatusBadge from '../components/StatusBadge.vue'
import { api, formatDate, notifySheetResult } from '../lib/api.js'
import { session } from '../lib/session.js'
import { notify } from '../lib/toast.js'

const users = ref([])
const loading = ref(true)
const error = ref('')
const search = ref('')
const roleFilter = ref('')
const formOpen = ref(false)
const editing = ref(null)
const saving = ref(false)
const deleting = ref(false)
const confirmDelete = ref(false)
const formError = ref('')
const form = reactive({})
const admins = computed(() => users.value.filter(item => item.role === 'admin').length)
const active = computed(() => users.value.filter(item => item.status === 'active').length)
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return users.value.filter(item => (!query || [item.name, item.email, item.institution].join(' ').toLowerCase().includes(query)) && (!roleFilter.value || item.role === roleFilter.value))
})

async function load() {
  loading.value = true; error.value = ''
  try { users.value = (await api('/admin/users')).users } catch (requestError) { error.value = requestError.message } finally { loading.value = false }
}
onMounted(load)
function openForm(item = null) {
  editing.value = item
  Object.assign(form, { name: item?.name || '', email: item?.email || '', institution: item?.institution || '', role: item?.role || 'researcher', status: item?.status || 'active', password: '' })
  formError.value = ''; formOpen.value = true
}
async function save() {
  saving.value = true; formError.value = ''
  try {
    const result = await api(editing.value ? `/admin/users/${editing.value.id}` : '/admin/users', { method: editing.value ? 'PATCH' : 'POST', body: { ...form } })
    notifySheetResult(notify, result, editing.value ? 'User account updated in Credentials sheet.' : 'User account added to Credentials sheet.', editing.value ? 'User account updated.' : 'User account created.')
    formOpen.value = false; await load()
  } catch (requestError) { formError.value = requestError.message } finally { saving.value = false }
}
async function removeUser() {
  if (!editing.value) return
  deleting.value = true
  try {
    const result = await api(`/admin/users/${editing.value.id}`, { method: 'DELETE' })
    notifySheetResult(notify, result, 'User account deleted from Credentials sheet.', 'User account deleted.')
    confirmDelete.value = false; formOpen.value = false; await load()
  } catch (requestError) { notify(requestError.message, 'error') } finally { deleting.value = false }
}
</script>

<template>
  <div class="records-page">
    <section class="records-intro"><div><span class="eyebrow">ACCESS CONTROL</span><h2>User management</h2><p>Create accounts, assign roles, disable access, and reset credentials without exposing password hashes or active sessions.</p></div><button class="button button-primary" @click="openForm()"><Plus :size="17" /> Create account</button></section>
    <section class="record-summary-row"><div><span>Total accounts</span><strong>{{ users.length }}</strong></div><div><span>Administrators</span><strong>{{ admins }}</strong></div><div><span>Active access</span><strong>{{ active }}</strong></div><p><ShieldCheck :size="18" /> Public registration creates researcher accounts only. At least one active admin is always required.</p></section>
    <section class="panel records-panel"><div class="records-toolbar"><label class="table-search"><Search :size="18" /><input v-model="search" type="search" placeholder="Search name, email, institution…" aria-label="Search users" /><button v-if="search" @click="search = ''" aria-label="Clear search"><X :size="15" /></button></label><label class="filter-select"><select v-model="roleFilter" aria-label="Filter role"><option value="">All roles</option><option value="admin">Administrators</option><option value="researcher">Researchers</option></select></label></div><div class="table-result-line"><span>{{ filtered.length }} user accounts</span><button v-if="search || roleFilter" @click="search = ''; roleFilter = ''">Reset filters</button></div>
      <div v-if="loading" class="page-loading compact"><span class="spinner dark"></span><p>Loading user accounts…</p></div><div v-else-if="error" class="page-error compact"><p>{{ error }}</p><button class="button button-secondary" @click="load">Try again</button></div>
      <div v-else-if="filtered.length" class="data-table-wrap"><table class="data-table user-table"><thead><tr><th>Account holder</th><th>Institution</th><th>Role</th><th>Status</th><th>Proposals</th><th>Created</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody><tr v-for="item in filtered" :key="item.id"><td data-label="Account holder"><div class="researcher-name-cell"><span class="account-avatar">{{ item.name.split(' ').map(part => part[0]).slice(0, 2).join('') }}</span><div><strong>{{ item.name }}<span v-if="item.id === session.user.id" class="you-chip">You</span></strong><span>{{ item.email }}</span></div></div></td><td data-label="Institution">{{ item.institution }}</td><td data-label="Role"><span class="role-badge" :class="item.role"><ShieldCheck v-if="item.role === 'admin'" :size="14" /><UserRound v-else :size="14" />{{ item.role === 'admin' ? 'Administrator' : 'Researcher' }}</span></td><td data-label="Status"><span class="account-state" :class="{ linked: item.status === 'active' }"><i></i>{{ item.status === 'active' ? 'Active' : 'Disabled' }}</span></td><td data-label="Proposals">{{ item.proposal_count }}</td><td data-label="Created"><span class="table-date">{{ formatDate(item.created_at) }}</span></td><td><button class="row-action" aria-label="Edit user" @click="openForm(item)"><Pencil :size="16" /></button></td></tr></tbody></table></div><div v-else class="table-empty"><Users :size="38" /><h3>No accounts match your filters</h3><p>Try a broader search or clear the role filter.</p></div>
    </section>
    <ModalDialog v-if="formOpen" :title="editing ? 'Edit user account' : 'Create user account'" :eyebrow="editing ? `ACCOUNT ${editing.id}` : 'NEW PORTAL ACCOUNT'" @close="formOpen = false"><form id="user-form" class="simple-form" @submit.prevent="save"><div v-if="formError" class="form-error">{{ formError }}</div><label class="field-group full-field"><span>Full name <b>*</b></span><input v-model.trim="form.name" required minlength="3" /></label><label class="field-group full-field"><span>Email address <b>*</b></span><input v-model.trim="form.email" type="email" required :disabled="!!editing" /><small v-if="editing">Email identifiers cannot be changed in this workspace.</small></label><label class="field-group full-field"><span>Institution <b>*</b></span><input v-model.trim="form.institution" required /></label><div class="form-grid"><label class="field-group"><span>Portal role</span><select v-model="form.role" :disabled="editing?.id === session.user.id"><option value="researcher">Researcher</option><option value="admin">Administrator</option></select></label><label class="field-group"><span>Account status</span><select v-model="form.status" :disabled="editing?.id === session.user.id"><option value="active">Active</option><option value="disabled">Disabled</option></select></label></div><label class="field-group full-field"><span>{{ editing ? 'Reset password (optional)' : 'Temporary password *' }}</span><input v-model="form.password" type="password" :required="!editing" autocomplete="new-password" placeholder="Uppercase, lowercase, number; 8+ characters" /><small>{{ editing ? 'Leave blank to retain the current password. Resetting signs this user out of active sessions.' : 'Ask the user to sign in and change this temporary password.' }}</small></label><p class="form-help"><KeyRound :size="16" /> Passwords are hashed before storage. Disabled accounts immediately lose protected API access and active sessions.</p></form><template #footer><button v-if="editing && editing.id !== session.user.id" type="button" class="button button-danger-ghost" @click="confirmDelete = true"><Trash2 :size="16" /> Delete</button><span class="footer-spacer"></span><button class="button button-secondary" @click="formOpen = false">Cancel</button><button class="button button-primary" type="submit" form="user-form" :disabled="saving || !form.name || !form.email || !form.institution || (!editing && !form.password)">{{ saving ? 'Saving…' : (editing ? 'Save account changes' : 'Create account') }}</button></template></ModalDialog>
    <ModalDialog v-if="confirmDelete" title="Delete user account?" eyebrow="CONFIRM ACCOUNT DELETION" @close="confirmDelete = false">
      <p class="confirm-copy"><strong>{{ editing?.name }}</strong> ({{ editing?.email }}) will be permanently removed from portal accounts and the <code>credentials</code> sheet.</p>
      <template #footer>
        <button class="button button-secondary" @click="confirmDelete = false">Cancel</button>
        <button class="button button-danger" :disabled="deleting" @click="removeUser"><Trash2 :size="16" /> {{ deleting ? 'Deleting…' : 'Delete account' }}</button>
      </template>
    </ModalDialog>
  </div>
</template>
