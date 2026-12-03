<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Download, FileCheck2, Link2, Pencil, Plus, Search, ShieldCheck, Trash2, X } from 'lucide-vue-next'
import ModalDialog from '../components/ModalDialog.vue'
import { api, downloadCsv, formatDate, notifySheetResult } from '../lib/api.js'
import { notify } from '../lib/toast.js'

const records = ref([])
const proposals = ref([])
const workbook = ref({ kpis: {} })
const loading = ref(true)
const error = ref('')
const search = ref('')
const page = ref(1)
const perPage = 15
const formOpen = ref(false)
const editing = ref(null)
const saving = ref(false)
const deleting = ref(false)
const confirmDelete = ref(false)
const formError = ref('')
const form = reactive({})
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return records.value.filter(item => !query || [item.source_project_id, item.proposal_id, item.title, item.investigator, item.kra, item.iso].join(' ').toLowerCase().includes(query))
})
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / perPage)))
const paginated = computed(() => filtered.value.slice((page.value - 1) * perPage, page.value * perPage))
watch(search, () => { page.value = 1 })
watch(pageCount, count => { if (page.value > count) page.value = count })
const linked = computed(() => records.value.filter(item => item.proposal_id).length)
const pchrd = computed(() => records.value.filter(item => item.pchrd_funded === 'Yes').length)
const lgu = computed(() => records.value.filter(item => item.lgu_policy_adopted === 'Yes').length)

async function load() {
  loading.value = true; error.value = ''
  try { const data = await api('/admin/compliance'); records.value = data.records; proposals.value = data.proposals; workbook.value = data.workbook } catch (requestError) { error.value = requestError.message } finally { loading.value = false }
}
onMounted(load)
function openForm(item = null) {
  editing.value = item
  Object.assign(form, { proposal_id: item?.proposal_id || '', kra: item?.kra || '', iso: item?.iso || '', pchrd_funded: item?.pchrd_funded || 'No', lgu_policy_adopted: item?.lgu_policy_adopted || 'No' })
  formError.value = ''; formOpen.value = true
}
async function save() {
  saving.value = true; formError.value = ''
  try {
    const result = await api(editing.value ? `/admin/compliance/${editing.value.id}` : '/admin/compliance', { method: editing.value ? 'PATCH' : 'POST', body: { ...form } })
    notifySheetResult(notify, result, 'Compliance record saved to Google Sheets.', 'Compliance record updated.'); formOpen.value = false; await load()
  } catch (requestError) { formError.value = requestError.message } finally { saving.value = false }
}
async function removeRecord() {
  if (!editing.value) return
  deleting.value = true
  try {
    const result = await api(`/admin/compliance/${editing.value.id}`, { method: 'DELETE' })
    notifySheetResult(notify, result, 'Compliance record deleted from Google Sheets.', 'Compliance record deleted.')
    confirmDelete.value = false; formOpen.value = false; await load()
  } catch (requestError) { notify(requestError.message, 'error') } finally { deleting.value = false }
}
function exportRecords() {
  downloadCsv('cmi-compliance-records.csv', filtered.value.map(item => ({ Project_ID: item.source_project_id || item.proposal_id || '', Linked_Proposal_ID: item.proposal_id || '', Project_Title: item.title || '', SUC_Levelling_KRA_Mapping: item.kra, ISO_21001_Clause_Ref: item.iso, PCHRD_Funded: item.pchrd_funded, LGU_Policy_Adopted: item.lgu_policy_adopted, Updated: item.updated_at })))
  notify(`${filtered.value.length} compliance records exported.`)
}
</script>

<template>
  <div class="records-page">
    <section class="records-intro"><div><span class="eyebrow">QUALITY & ACCOUNTABILITY</span><h2>Compliance monitoring</h2><p>Track KRA, ISO, PCHRD funding, and local policy adoption alongside the correct proposal record.</p></div><button class="button button-primary" @click="openForm()"><Plus :size="17" /> Add compliance record</button></section>
    <section class="metric-grid compact-metrics"><article><div class="metric-icon green"><ClipboardCheck /></div><span>Total records</span><strong>{{ records.length }}</strong><p>Compliance monitoring entries</p></article><article><div class="metric-icon blue"><Link2 /></div><span>Linked to proposals</span><strong>{{ linked }}</strong><p>{{ records.length - linked }} unlinked source records</p></article><article><div class="metric-icon violet"><ShieldCheck /></div><span>PCHRD funded</span><strong>{{ pchrd }}</strong><p>Recorded funding compliance</p></article><article><div class="metric-icon amber"><FileCheck2 /></div><span>LGU policy adopted</span><strong>{{ lgu }}</strong><p>{{ workbook.kpis.lgu_policy_adopted_count ?? 0 }} in the workbook’s first-49-row KPI range</p></article></section>
    <div class="integrity-banner"><CheckCircle2 :size="20" /><p><strong>Source-data integrity:</strong> 49 records join to the proposal masterlist; source IDs 050–100 remain unlinked with their exact IDs. The workbook KPI range reports {{ workbook.kpis.lgu_policy_adopted_count ?? 0 }} LGU adoptions, while all {{ records.length }} records contain {{ lgu }}.</p></div>
    <section class="panel records-panel"><div class="records-toolbar"><label class="table-search"><Search :size="18" /><input v-model="search" type="search" placeholder="Search proposal, KRA, ISO…" aria-label="Search compliance records" /><button v-if="search" @click="search = ''" aria-label="Clear search"><X :size="15" /></button></label><button class="button button-secondary button-small export-button" :disabled="!filtered.length" @click="exportRecords"><Download :size="16" /> Export CSV</button></div><div class="table-result-line"><span>Showing <strong>{{ paginated.length }}</strong> of {{ filtered.length }} compliance records</span></div>
      <div v-if="loading" class="page-loading compact"><span class="spinner dark"></span><p>Loading compliance records…</p></div><div v-else-if="error" class="page-error compact"><p>{{ error }}</p><button class="button button-secondary" @click="load">Try again</button></div>
      <div v-else-if="paginated.length" class="data-table-wrap"><table class="data-table"><thead><tr><th>Linked proposal</th><th>KRA</th><th>ISO / certification</th><th>PCHRD funded</th><th>LGU policy adopted</th><th>Updated</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody><tr v-for="item in paginated" :key="item.id"><td data-label="Linked proposal"><strong class="table-primary">{{ item.title || 'Unlinked source record' }}</strong><span class="table-secondary">{{ item.source_project_id || item.proposal_id || 'No source project ID supplied' }}<template v-if="item.institution"> · {{ item.institution }}</template></span></td><td data-label="KRA"><span class="objective-chip">{{ item.kra || 'Not set' }}</span></td><td data-label="ISO / certification">{{ item.iso || 'Not recorded' }}</td><td data-label="PCHRD funded"><span class="yes-no" :class="item.pchrd_funded.toLowerCase()">{{ item.pchrd_funded }}</span></td><td data-label="LGU policy adopted"><span class="yes-no" :class="item.lgu_policy_adopted.toLowerCase()">{{ item.lgu_policy_adopted }}</span></td><td data-label="Updated"><span class="table-date">{{ formatDate(item.updated_at) }}</span></td><td><button class="row-action" @click="openForm(item)" aria-label="Edit compliance"><Pencil :size="16" /></button></td></tr></tbody></table></div><div v-else class="table-empty"><ClipboardCheck :size="38" /><h3>No compliance records found</h3><p>Add a record or clear the current search.</p></div>
      <footer v-if="pageCount > 1" class="table-pagination"><span>Page {{ page }} of {{ pageCount }}</span><div><button :disabled="page <= 1" aria-label="Previous compliance page" @click="page--"><ChevronLeft :size="17" /></button><button v-for="number in pageCount" :key="number" :class="{ active: number === page }" @click="page = number">{{ number }}</button><button :disabled="page >= pageCount" aria-label="Next compliance page" @click="page++"><ChevronRight :size="17" /></button></div></footer>
    </section>
    <ModalDialog v-if="formOpen" :title="editing ? 'Edit compliance record' : 'Add compliance record'" :eyebrow="editing ? `RECORD ${editing.id}` : 'NEW COMPLIANCE RECORD'" @close="formOpen = false"><form id="compliance-form" class="simple-form" @submit.prevent="save"><div v-if="formError" class="form-error">{{ formError }}</div><label class="field-group full-field"><span>Linked proposal</span><select v-model="form.proposal_id"><option value="">Unlinked / not yet identified</option><option v-for="item in proposals" :key="item.id" :value="item.id">{{ item.id }} · {{ item.title }}</option></select><small>Leave unlinked when the source does not establish proposal ownership.</small></label><div class="form-grid"><label class="field-group"><span>Key Result Area</span><input v-model.trim="form.kra" placeholder="e.g. KRA 3" /></label><label class="field-group"><span>ISO / certification</span><input v-model.trim="form.iso" placeholder="Not yet recorded" /></label><label class="field-group"><span>PCHRD funded</span><select v-model="form.pchrd_funded"><option>No</option><option>Yes</option></select></label><label class="field-group"><span>LGU policy adopted</span><select v-model="form.lgu_policy_adopted"><option>No</option><option>Yes</option></select></label></div></form><template #footer><button v-if="editing" type="button" class="button button-danger-ghost" @click="confirmDelete = true"><Trash2 :size="16" /> Delete</button><span class="footer-spacer"></span><button class="button button-secondary" @click="formOpen = false">Cancel</button><button class="button button-primary" type="submit" form="compliance-form" :disabled="saving">{{ saving ? 'Saving…' : 'Save compliance record' }}</button></template></ModalDialog>
    <ModalDialog v-if="confirmDelete" title="Delete compliance record?" eyebrow="CONFIRM RECORD DELETION" @close="confirmDelete = false">
      <p class="confirm-copy">Compliance record <strong>#{{ editing?.id }}</strong> will be permanently removed.</p>
      <template #footer>
        <button class="button button-secondary" @click="confirmDelete = false">Cancel</button>
        <button class="button button-danger" :disabled="deleting" @click="removeRecord"><Trash2 :size="16" /> {{ deleting ? 'Deleting…' : 'Delete record' }}</button>
      </template>
    </ModalDialog>
  </div>
</template>
