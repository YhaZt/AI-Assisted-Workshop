<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, Eye, FilePlus2, Files, Pencil, Search, Trash2, UserRound, X } from 'lucide-vue-next'
import ModalDialog from '../components/ModalDialog.vue'
import StatusBadge from '../components/StatusBadge.vue'
import ProposalForm from './ProposalForm.vue'
import { api, downloadCsv, formatDate, formatMoney, notifySheetResult } from '../lib/api.js'
import { session } from '../lib/session.js'
import { notify } from '../lib/toast.js'

const route = useRoute()
const router = useRouter()
const isAdmin = computed(() => session.user?.role === 'admin')
const proposals = ref([])
const meta = ref({ objectives: [], committees: [], statuses: [] })
const loading = ref(true)
const error = ref('')
const filters = reactive({ search: '', status: String(route.query.status || ''), objective: '', committee: String(route.query.committee || '') })
const page = ref(1)
const perPage = 12
const selected = ref(null)
const detailLoading = ref(false)
const formOpen = ref(false)
const formProposal = ref(null)
const formKey = ref(0)
const saving = ref(false)
const formError = ref('')
const confirmDelete = ref(false)
const deleting = ref(false)

const filtered = computed(() => {
  const query = filters.search.trim().toLowerCase()
  return proposals.value.filter(item => (!query || [item.id, item.title, item.investigator, item.institution].join(' ').toLowerCase().includes(query))
    && (!filters.status || item.status === filters.status) && (!filters.objective || item.objective === filters.objective)
    && (!filters.committee || item.committee === filters.committee))
})
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / perPage)))
const paginated = computed(() => filtered.value.slice((page.value - 1) * perPage, page.value * perPage))
const reviewCount = computed(() => proposals.value.filter(item => item.status === 'Proposed').length)
const canDelete = computed(() => selected.value && (isAdmin.value || selected.value.status === 'Draft'))

watch(() => [filters.search, filters.status, filters.objective, filters.committee], () => { page.value = 1 })
watch(() => route.query, query => {
  if (query.new === '1') openForm()
  if (query.open) openDetails(String(query.open))
  if (query.status && filters.status !== query.status) filters.status = String(query.status)
}, { immediate: true })

async function load() {
  loading.value = true; error.value = ''
  try {
    const [records, metadata] = await Promise.all([api('/proposals'), api('/meta')])
    proposals.value = records.proposals
    meta.value = metadata
  } catch (requestError) { error.value = requestError.message } finally { loading.value = false }
}
onMounted(load)

function clearRouteQuery() {
  if (Object.keys(route.query).length) router.replace({ query: {} })
}
function resetFilters() { Object.assign(filters, { search: '', status: '', objective: '', committee: '' }) }
function formatPercent(value) { return value === null || value === undefined ? 'Not available' : `${(Number(value) * 100).toFixed(1)}%` }
function openForm(proposal = null) {
  formProposal.value = proposal
  formKey.value += 1
  formError.value = ''
  formOpen.value = true
}
function closeForm() { formOpen.value = false; formProposal.value = null; clearRouteQuery() }
async function openDetails(id) {
  detailLoading.value = true
  try { selected.value = (await api(`/proposals/${encodeURIComponent(id)}`)).proposal } catch (requestError) { notify(requestError.message, 'error'); clearRouteQuery() } finally { detailLoading.value = false }
}
function closeDetails() { selected.value = null; clearRouteQuery() }
function editSelected() { const proposal = selected.value; selected.value = null; openForm(proposal) }

async function saveProposal(payload) {
  saving.value = true; formError.value = ''
  try {
    const result = await api(formProposal.value ? `/proposals/${formProposal.value.id}` : '/proposals', { method: formProposal.value ? 'PATCH' : 'POST', body: payload })
    const syncedMsg = formProposal.value ? 'Proposal changes saved to Google Sheets.' : (payload.status === 'Draft' ? 'Draft saved to Google Sheets.' : `Proposal ${result.proposal.id} submitted to Google Sheets.`)
    const localMsg = formProposal.value ? 'Proposal changes updated.' : (payload.status === 'Draft' ? 'Draft created.' : `Proposal ${result.proposal.id} created.`)
    notifySheetResult(notify, result, syncedMsg, localMsg)
    closeForm()
    await load()
  } catch (requestError) { formError.value = requestError.message } finally { saving.value = false }
}

async function deleteProposal() {
  deleting.value = true
  try {
    const result = await api(`/proposals/${selected.value.id}`, { method: 'DELETE' })
    notifySheetResult(notify, result, 'Proposal deleted from Google Sheets.', 'Proposal deleted.')
    confirmDelete.value = false; closeDetails(); await load()
  } catch (requestError) { notify(requestError.message, 'error') } finally { deleting.value = false }
}

function exportProposals() {
  downloadCsv(`cmi-${isAdmin.value ? 'proposals' : 'my-research'}-${new Date().toISOString().slice(0, 10)}.csv`, filtered.value.map(item => ({
    Proposal_ID: item.id, Project_Title: item.title, Executive_Abstract: item.abstract, Lead_CMI: item.institution,
    Principal_Investigator: item.investigator, NUHRA_Priority_Theme: item.theme, Ethics_Clearance_Status: item.ethics,
    Project_Status: item.status, MHRDC_Strategic_Objective: item.objective, Lead_Committee: item.committee,
    MHRDC_Strategic_Initiative: item.initiative, Approved_Budget_PHP: item.approved_budget ?? '',
    Total_Obligated_PHP: item.obligated_budget ?? '', Total_Disbursed_PHP: item.disbursed_budget ?? '',
    Disbursement_Rate_Pct: item.disbursement_rate === null ? '' : Math.round(item.disbursement_rate * 1000) / 10,
    Start_Date: item.start_date, Target_Completion_Date: item.target_date, Days_Elapsed: item.days_elapsed ?? '',
    Risk_Status: item.risk_status, SUC_Levelling_KRA_Mapping: item.kra || '', ISO_21001_Clause_Ref: item.iso || '',
    PCHRD_Funded: item.pchrd_funded || '', LGU_Policy_Adopted: item.lgu_policy_adopted || '', Updated: item.updated_at,
  })))
  notify(`${filtered.value.length} proposal records exported.`)
}
</script>

<template>
  <div class="records-page">
    <section class="records-intro"><div><span class="eyebrow">{{ isAdmin ? 'PORTFOLIO OPERATIONS' : 'RESEARCHER SUBMISSIONS' }}</span><h2>{{ isAdmin ? 'Proposal management' : 'My research proposals' }}</h2><p>{{ isAdmin ? 'Review submissions, manage implementation details, and monitor every project’s strategic alignment.' : 'Prepare drafts, submit new research, and follow each proposal through the review and implementation process.' }}</p></div><button class="button button-primary" @click="openForm()"><FilePlus2 :size="17" />{{ isAdmin ? 'Add proposal' : 'New proposal' }}</button></section>
    <section class="record-summary-row"><div><span>Total records</span><strong>{{ proposals.length }}</strong></div><div><span>Awaiting review</span><strong>{{ reviewCount }}</strong></div><div><span>Currently shown</span><strong>{{ filtered.length }}</strong></div><p><Files :size="18" />{{ isAdmin ? 'All changes are recorded in the activity log.' : 'You can edit drafts and proposed submissions. Implementation-stage records are admin-managed.' }}</p></section>

    <section class="panel records-panel">
      <div class="records-toolbar"><label class="table-search"><Search :size="18" /><input v-model="filters.search" type="search" placeholder="Search ID, title, investigator, institution…" aria-label="Search proposals" /><button v-if="filters.search" aria-label="Clear search" @click="filters.search = ''"><X :size="15" /></button></label><label class="filter-select"><select v-model="filters.status" aria-label="Filter by status"><option value="">All statuses</option><option v-for="item in meta.statuses" :key="item">{{ item }}</option></select><ChevronDown :size="15" /></label><label class="filter-select objective-filter"><select v-model="filters.objective" aria-label="Filter by objective"><option value="">All objectives</option><option v-for="item in meta.objectives" :key="item.code" :value="`${item.code}: ${item.name}`">{{ item.code }} · {{ item.name }}</option></select><ChevronDown :size="15" /></label><label class="filter-select"><select v-model="filters.committee" aria-label="Filter by lead committee"><option value="">All committees</option><option v-for="item in meta.committees" :key="item.committee" :value="item.committee">{{ item.committee }}</option></select><ChevronDown :size="15" /></label><button class="button button-secondary button-small export-button" :disabled="!filtered.length" @click="exportProposals"><Download :size="16" /> Export CSV</button></div>
      <div class="table-result-line"><span>Showing <strong>{{ paginated.length }}</strong> of {{ filtered.length }} proposals</span><button v-if="filters.search || filters.status || filters.objective || filters.committee" @click="resetFilters">Reset filters</button></div>
      <div v-if="loading" class="page-loading compact"><span class="spinner dark"></span><p>Loading proposal records…</p></div>
      <div v-else-if="error" class="page-error compact"><p>{{ error }}</p><button class="button button-secondary" @click="load">Try again</button></div>
      <div v-else-if="paginated.length" class="data-table-wrap"><table class="data-table proposal-table"><thead><tr><th>Proposal</th><th>Research ownership</th><th>Alignment</th><th>Status</th><th>Last updated</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody><tr v-for="item in paginated" :key="item.id" @click="openDetails(item.id)"><td data-label="Proposal"><div class="proposal-title-cell"><span class="proposal-file-icon"><Files :size="18" /></span><div><strong>{{ item.title }}</strong><span>{{ item.id }}<template v-if="isAdmin && item.owner_name"> · {{ item.owner_name }}</template></span></div></div></td><td data-label="Research ownership"><strong class="table-primary">{{ item.investigator }}</strong><span class="table-secondary">{{ item.institution }}</span></td><td data-label="Alignment"><span class="objective-chip">{{ item.objective.split(':')[0] }}</span><span class="table-secondary committee-text">{{ item.committee }}</span></td><td data-label="Status"><StatusBadge :value="item.status" /><span class="table-secondary ethics-text">Ethics: {{ item.ethics }}</span></td><td data-label="Last updated"><span class="table-date">{{ formatDate(item.updated_at) }}</span></td><td><button class="row-action" aria-label="View proposal" @click.stop="openDetails(item.id)"><Eye :size="17" /></button></td></tr></tbody></table></div>
      <div v-else class="table-empty"><FilePlus2 :size="38" /><h3>{{ proposals.length ? 'No proposals match your filters' : 'No proposals yet' }}</h3><p>{{ proposals.length ? 'Try changing the search or filters.' : 'Create a proposal to begin building your research workspace.' }}</p><button v-if="!proposals.length" class="button button-primary" @click="openForm()">Create proposal</button><button v-else class="button button-secondary" @click="resetFilters">Clear filters</button></div>
      <footer v-if="pageCount > 1" class="table-pagination"><span>Page {{ page }} of {{ pageCount }}</span><div><button :disabled="page <= 1" aria-label="Previous page" @click="page--"><ChevronLeft :size="17" /></button><button v-for="number in pageCount" :key="number" v-show="pageCount <= 7 || Math.abs(number - page) <= 1 || number === 1 || number === pageCount" :class="{ active: number === page }" @click="page = number">{{ number }}</button><button :disabled="page >= pageCount" aria-label="Next page" @click="page++"><ChevronRight :size="17" /></button></div></footer>
    </section>

    <ModalDialog v-if="selected" :title="selected.title" :eyebrow="`${selected.id} · ${selected.objective}`" wide @close="closeDetails">
      <div class="proposal-detail-banner"><StatusBadge :value="selected.status" /><span>{{ selected.committee }}</span><span><CalendarDays :size="15" /> Updated {{ formatDate(selected.updated_at) }}</span></div>
      <div class="detail-section"><h3>Executive abstract</h3><p class="detail-abstract">{{ selected.abstract || 'No abstract has been provided for this draft.' }}</p></div>
      <dl class="detail-grid"><div><dt>Principal investigator</dt><dd>{{ selected.investigator }}</dd></div><div><dt>Lead institution</dt><dd>{{ selected.institution }}</dd></div><div><dt>Research theme</dt><dd>{{ selected.theme || 'Not specified' }}</dd></div><div><dt>Ethics clearance</dt><dd><StatusBadge :value="selected.ethics" /></dd></div><div><dt>Proposed timeline</dt><dd>{{ selected.start_date || 'Start not set' }} → {{ selected.target_date || 'Target not set' }}</dd></div><div><dt>Account owner</dt><dd>{{ selected.owner_name || (isAdmin ? 'Administrator-managed record' : session.user.name) }}</dd></div></dl>
      <div class="detail-section"><h3>Strategic initiative / intended output</h3><p>{{ selected.initiative || 'No specific initiative recorded.' }}</p></div>
      <div class="detail-section"><h3>Budget, milestones & risk</h3><div class="finance-detail-grid"><div><span>Approved budget</span><strong>{{ selected.approved_budget === null ? 'Not reported' : formatMoney(selected.approved_budget) }}</strong></div><div><span>Total obligated</span><strong>{{ selected.obligated_budget === null ? 'Not reported' : formatMoney(selected.obligated_budget) }}</strong></div><div><span>Total disbursed</span><strong>{{ selected.disbursed_budget === null ? 'Not reported' : formatMoney(selected.disbursed_budget) }}</strong></div><div><span>Disbursement rate (BUR)</span><strong>{{ formatPercent(selected.disbursement_rate) }}</strong></div><div><span>Days elapsed</span><strong>{{ selected.days_elapsed ?? 'Start date not set' }}</strong></div><div><span>Risk status</span><strong>{{ selected.risk_status || 'Not assessed' }}</strong></div></div></div>
      <div class="detail-section"><h3>SUC / ISO compliance & policy translation</h3><dl class="detail-grid"><div><dt>SUC levelling KRA</dt><dd>{{ selected.kra || 'Not recorded' }}</dd></div><div><dt>ISO 21001 clause</dt><dd>{{ selected.iso || 'Not recorded' }}</dd></div><div><dt>PCHRD funded</dt><dd>{{ selected.pchrd_funded || 'Not recorded' }}</dd></div><div><dt>LGU policy adopted</dt><dd>{{ selected.lgu_policy_adopted || 'Not recorded' }}</dd></div></dl></div>
      <div v-if="selected.review_notes" class="review-note"><UserRound :size="19" /><div><h3>Review notes</h3><p>{{ selected.review_notes }}</p></div></div>
      <template #footer><button v-if="canDelete" class="button button-danger-ghost" @click="confirmDelete = true"><Trash2 :size="16" /> Delete</button><span class="footer-spacer"></span><button class="button button-secondary" @click="closeDetails">Close</button><button v-if="isAdmin || ['Draft', 'Proposed'].includes(selected.status)" class="button button-primary" @click="editSelected"><Pencil :size="16" /> {{ isAdmin ? 'Review / edit' : 'Edit proposal' }}</button></template>
    </ModalDialog>

    <ModalDialog v-if="formOpen" :title="formProposal ? (isAdmin ? 'Review and edit proposal' : 'Edit research proposal') : (isAdmin ? 'Add a proposal' : 'Submit a research proposal')" :eyebrow="formProposal?.id || 'NEW CMI RECORD'" full @close="closeForm"><ProposalForm :key="formKey" :proposal="formProposal" :saving="saving" :server-error="formError" @save="saveProposal" @cancel="closeForm" /></ModalDialog>
    <ModalDialog v-if="confirmDelete" title="Delete this proposal?" eyebrow="CONFIRM RECORD DELETION" @close="confirmDelete = false"><p class="confirm-copy"><strong>{{ selected?.id }}</strong> and its proposal details will be permanently removed. This action is recorded in the activity log and cannot be undone.</p><template #footer><button class="button button-secondary" @click="confirmDelete = false">Cancel</button><button class="button button-danger" :disabled="deleting" @click="deleteProposal"><Trash2 :size="16" />{{ deleting ? 'Deleting…' : 'Delete proposal' }}</button></template></ModalDialog>
    <div v-if="detailLoading" class="loading-floating"><span class="spinner"></span> Loading proposal…</div>
  </div>
</template>
