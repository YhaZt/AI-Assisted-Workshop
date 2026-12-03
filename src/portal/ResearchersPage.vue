<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Award, ChevronLeft, ChevronRight, Download, GraduationCap, Mail, Pencil, Plus, Search, Trash2, UserRound, Users, X } from 'lucide-vue-next'
import ModalDialog from '../components/ModalDialog.vue'
import { api, downloadCsv, notifySheetResult } from '../lib/api.js'
import { notify } from '../lib/toast.js'

const researchers = ref([])
const loading = ref(true)
const error = ref('')
const search = ref('')
const institution = ref('')
const page = ref(1)
const perPage = 12
const formOpen = ref(false)
const editing = ref(null)
const saving = ref(false)
const deleting = ref(false)
const confirmDelete = ref(false)
const formError = ref('')
const form = reactive({})
const institutions = computed(() => [...new Set(researchers.value.map(item => item.institution))].sort())
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return researchers.value.filter(item => (!query || [item.id, item.name, item.specialization, item.email].join(' ').toLowerCase().includes(query)) && (!institution.value || item.institution === institution.value))
})
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / perPage)))
const paginated = computed(() => filtered.value.slice((page.value - 1) * perPage, page.value * perPage))
const accountCount = computed(() => researchers.value.filter(item => item.user_id).length)
const totalCitations = computed(() => researchers.value.reduce((sum, item) => sum + item.citations, 0))
watch([search, institution], () => { page.value = 1 })

async function load() {
  loading.value = true; error.value = ''
  try { researchers.value = (await api('/admin/researchers')).researchers } catch (requestError) { error.value = requestError.message } finally { loading.value = false }
}
onMounted(load)
function openForm(item = null) {
  editing.value = item
  Object.assign(form, { name: item?.name || '', institution: item?.institution || '', degree: item?.degree || 'Ph.D.', specialization: item?.specialization || '', citations: item?.citations || 0, h_index: item?.h_index || 0, email: item?.email || '' })
  formError.value = ''; formOpen.value = true
}
async function save() {
  saving.value = true; formError.value = ''
  try {
    const result = await api(editing.value ? `/admin/researchers/${editing.value.id}` : '/admin/researchers', { method: editing.value ? 'PATCH' : 'POST', body: { ...form } })
    notifySheetResult(notify, result, editing.value ? 'Researcher profile updated in Google Sheets.' : 'Researcher profile added to Google Sheets.', editing.value ? 'Researcher profile updated.' : 'Researcher profile added.')
    formOpen.value = false; await load()
  } catch (requestError) { formError.value = requestError.message } finally { saving.value = false }
}
async function removeResearcher() {
  if (!editing.value) return
  deleting.value = true
  try {
    const result = await api(`/admin/researchers/${editing.value.id}`, { method: 'DELETE' })
    notifySheetResult(notify, result, 'Researcher profile deleted from Google Sheets.', 'Researcher profile deleted.')
    confirmDelete.value = false; formOpen.value = false; await load()
  } catch (requestError) { notify(requestError.message, 'error') } finally { deleting.value = false }
}
function exportDirectory() {
  downloadCsv('cmi-researcher-directory.csv', filtered.value.map(item => ({ Researcher_ID: item.id, Name: item.name, Institution: item.institution, Degree: item.degree, Specialization: item.specialization, Citations: item.citations, H_Index: item.h_index, Email: item.email, Linked_Account: item.account_email || '' })))
  notify(`${filtered.value.length} researcher profiles exported.`)
}
</script>

<template>
  <div class="records-page">
    <section class="records-intro"><div><span class="eyebrow">CONSORTIUM EXPERTISE</span><h2>Researcher directory</h2><p>Maintain researcher profiles, institutional affiliations, expertise, and linked portal accounts.</p></div><button class="button button-primary" @click="openForm()"><Plus :size="17" /> Add researcher</button></section>
    <section class="record-summary-row"><div><span>Researcher profiles</span><strong>{{ researchers.length }}</strong></div><div><span>Linked accounts</span><strong>{{ accountCount }}</strong></div><div><span>Recorded citations</span><strong>{{ totalCitations }}</strong></div><p><Users :size="18" /> Contact details are restricted to the protected admin workspace.</p></section>
    <section class="panel records-panel">
      <div class="records-toolbar"><label class="table-search"><Search :size="18" /><input v-model="search" type="search" placeholder="Search name, expertise, ID, email…" aria-label="Search researchers" /><button v-if="search" aria-label="Clear search" @click="search = ''"><X :size="15" /></button></label><label class="filter-select"><select v-model="institution" aria-label="Filter institution"><option value="">All institutions</option><option v-for="item in institutions" :key="item">{{ item }}</option></select></label><button class="button button-secondary button-small export-button" :disabled="!filtered.length" @click="exportDirectory"><Download :size="16" /> Export CSV</button></div>
      <div class="table-result-line"><span>Showing <strong>{{ paginated.length }}</strong> of {{ filtered.length }} researcher profiles</span><button v-if="search || institution" @click="search = ''; institution = ''">Reset filters</button></div>
      <div v-if="loading" class="page-loading compact"><span class="spinner dark"></span><p>Loading researcher directory…</p></div><div v-else-if="error" class="page-error compact"><p>{{ error }}</p><button class="button button-secondary" @click="load">Try again</button></div>
      <div v-else-if="paginated.length" class="data-table-wrap"><table class="data-table researcher-table"><thead><tr><th>Researcher</th><th>Institution & expertise</th><th>Research metrics</th><th>Account</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody><tr v-for="item in paginated" :key="item.id"><td data-label="Researcher"><div class="researcher-name-cell"><span class="researcher-avatar">{{ item.name.replace(/^Dr\.|^Prof\.|^Engr\./, '').trim().split(' ').map(part => part[0]).slice(0, 2).join('') }}</span><div><strong>{{ item.name }}</strong><span>{{ item.id }} · {{ item.degree || 'Degree not recorded' }}</span></div></div></td><td data-label="Institution & expertise"><strong class="table-primary">{{ item.institution }}</strong><span class="table-secondary">{{ item.specialization || 'Specialization not recorded' }}</span><a v-if="item.email" class="table-email" :href="`mailto:${item.email}`"><Mail :size="13" />{{ item.email }}</a></td><td data-label="Research metrics"><div class="research-metrics"><span><Award :size="15" /><strong>{{ item.citations }}</strong> citations</span><span><strong>{{ item.h_index }}</strong> h-index</span><span><strong>{{ item.proposal_count }}</strong> proposals</span></div></td><td data-label="Account"><span v-if="item.account_email" class="account-state linked"><i></i>Linked</span><span v-else class="account-state"><i></i>Directory only</span></td><td><button class="row-action" aria-label="Edit researcher" @click="openForm(item)"><Pencil :size="16" /></button></td></tr></tbody></table></div>
      <div v-else class="table-empty"><UserRound :size="38" /><h3>No researchers match your search</h3><p>Reset the filters or add a new researcher profile.</p><button class="button button-secondary" @click="search = ''; institution = ''">Clear filters</button></div>
      <footer v-if="pageCount > 1" class="table-pagination"><span>Page {{ page }} of {{ pageCount }}</span><div><button :disabled="page <= 1" @click="page--"><ChevronLeft :size="17" /></button><button v-for="number in pageCount" :key="number" :class="{ active: number === page }" @click="page = number">{{ number }}</button><button :disabled="page >= pageCount" @click="page++"><ChevronRight :size="17" /></button></div></footer>
    </section>

    <ModalDialog v-if="formOpen" :title="editing ? 'Edit researcher profile' : 'Add researcher profile'" :eyebrow="editing?.id || 'NEW DIRECTORY RECORD'" @close="formOpen = false">
      <form id="researcher-form" class="simple-form" @submit.prevent="save"><div v-if="formError" class="form-error">{{ formError }}</div><label class="field-group full-field"><span>Full name <b>*</b></span><input v-model.trim="form.name" required minlength="3" placeholder="Researcher’s full name" /></label><label class="field-group full-field"><span>Institution <b>*</b></span><input v-model.trim="form.institution" required placeholder="Institution name" /></label><div class="form-grid"><label class="field-group"><span>Highest degree</span><select v-model="form.degree"><option value="">Not recorded</option><option>Ph.D.</option><option>MSc</option><option>MA</option><option>MD</option><option>Bachelor’s degree</option></select></label><label class="field-group"><span>Email address</span><input v-model.trim="form.email" type="email" placeholder="Optional contact email" /></label><label class="field-group full-field"><span>Specialization</span><textarea v-model.trim="form.specialization" rows="3" placeholder="Research areas, technical expertise, or academic focus"></textarea></label><label class="field-group"><span>Recorded citations</span><input v-model.number="form.citations" type="number" min="0" /></label><label class="field-group"><span>H-index</span><input v-model.number="form.h_index" type="number" min="0" /></label></div><p class="form-help"><GraduationCap :size="16" /> Account linking is managed through User management. This form edits the researcher’s directory profile.</p></form>
      <template #footer>
        <button v-if="editing" type="button" class="button button-danger-ghost" @click="confirmDelete = true"><Trash2 :size="16" /> Delete</button>
        <span class="footer-spacer"></span>
        <button class="button button-secondary" @click="formOpen = false">Cancel</button>
        <button class="button button-primary" type="submit" form="researcher-form" :disabled="saving || !form.name || !form.institution">{{ saving ? 'Saving…' : 'Save researcher profile' }}</button>
      </template>
    </ModalDialog>

    <ModalDialog v-if="confirmDelete" title="Delete researcher profile?" eyebrow="CONFIRM RECORD DELETION" @close="confirmDelete = false">
      <p class="confirm-copy"><strong>{{ editing?.name }}</strong> ({{ editing?.id }}) will be permanently removed from the directory.</p>
      <template #footer>
        <button class="button button-secondary" @click="confirmDelete = false">Cancel</button>
        <button class="button button-danger" :disabled="deleting" @click="removeResearcher"><Trash2 :size="16" /> {{ deleting ? 'Deleting…' : 'Delete researcher' }}</button>
      </template>
    </ModalDialog>
  </div>
</template>
