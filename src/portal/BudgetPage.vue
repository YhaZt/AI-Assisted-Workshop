<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { AlertTriangle, BarChart3, Calculator, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Database, Download, Eye, Pencil, Search, ShieldCheck, Target, WalletCards, X } from 'lucide-vue-next'
import ModalDialog from '../components/ModalDialog.vue'
import ProposalForm from './ProposalForm.vue'
import { api, downloadCsv, formatMoney, notifySheetResult } from '../lib/api.js'
import { notify } from '../lib/toast.js'

const records = ref([])
const meta = ref({ committees: [] })
const plan = ref({ committees: [], alignment: [], workbook: { kpis: {}, formulas: [] } })
const formulaDefinitions = computed(() => plan.value.workbook.formulas || [])
const reconciliation = computed(() => plan.value.workbook.reconciliation || null)
const planView = ref('committees')
const loading = ref(true)
const error = ref('')
const filters = reactive({ search: '', committee: '', risk: '' })
const page = ref(1)
const perPage = 15
const editing = ref(null)
const saving = ref(false)
const formError = ref('')

const filtered = computed(() => {
  const query = filters.search.trim().toLowerCase()
  return records.value.filter(item => {
    const matchesQuery = !query || [item.id, item.title, item.investigator, item.institution].join(' ').toLowerCase().includes(query)
    const risk = String(item.risk_status || '').toLowerCase()
    const matchesRisk = !filters.risk || (filters.risk === 'Not assessed' ? !risk : risk.includes(filters.risk.toLowerCase()))
    return matchesQuery && (!filters.committee || item.committee === filters.committee) && matchesRisk
  })
})
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / perPage)))
const paginated = computed(() => filtered.value.slice((page.value - 1) * perPage, page.value * perPage))
const totals = computed(() => filtered.value.reduce((sum, item) => ({
  approved: sum.approved + Number(item.approved_budget || 0),
  obligated: sum.obligated + Number(item.obligated_budget || 0),
  disbursed: sum.disbursed + Number(item.disbursed_budget || 0),
  risks: sum.risks + (/high|delayed/i.test(item.risk_status || '') ? 1 : 0),
  reported: sum.reported + (item.approved_budget !== null || item.obligated_budget !== null || item.disbursed_budget !== null ? 1 : 0),
  approvedReported: sum.approvedReported + (item.approved_budget !== null ? 1 : 0),
  obligatedReported: sum.obligatedReported + (item.obligated_budget !== null ? 1 : 0),
  disbursedReported: sum.disbursedReported + (item.disbursed_budget !== null ? 1 : 0),
  riskReported: sum.riskReported + (String(item.risk_status || '').trim() ? 1 : 0),
}), { approved: 0, obligated: 0, disbursed: 0, risks: 0, reported: 0, approvedReported: 0, obligatedReported: 0, disbursedReported: 0, riskReported: 0 }))
const overallBur = computed(() => totals.value.approved > 0 ? totals.value.disbursed / totals.value.approved : 0)
const visibleCommitteePlans = computed(() => plan.value.committees.filter(item => !filters.committee || item.committee === filters.committee))
const visibleObjectivePlans = computed(() => plan.value.alignment.filter(item => !filters.committee || item.committee === filters.committee))
const planTotals = computed(() => visibleCommitteePlans.value.reduce((sum, item) => ({
  benchmark: sum.benchmark + Number(item.benchmark || 0), planned: sum.planned + Number(item.planned || 0),
  risks: sum.risks + Number(item.high_risks || 0), linked: sum.linked + Number(item.current || 0),
}), { benchmark: 0, planned: 0, risks: 0, linked: 0 }))
const objectivePlanBenchmark = computed(() => visibleObjectivePlans.value.reduce((sum, item) => sum + Number(item.benchmark || 0), 0))
const activePlanBenchmark = computed(() => planView.value === 'committees' ? planTotals.value.benchmark : objectivePlanBenchmark.value)
const activePlanRows = computed(() => (planView.value === 'committees' ? visibleCommitteePlans.value : visibleObjectivePlans.value).map(item => ({
  ...item, committeeView: planView.value === 'committees',
  referenceName: planView.value === 'committees' ? `Committee Benchmark: ${item.committee}` : `${item.code}: ${item.name}`,
})))
const formulaLiveValues = computed(() => {
  const kpis = plan.value.workbook.kpis || {}
  return {
    links: `${records.value.length} project links`,
    project_bur: `${records.value.filter(item => item.disbursement_rate !== null).length} calculable rows`,
    elapsed: `${records.value.filter(item => item.days_elapsed !== null).length} calculable rows`,
    explorer: `${filtered.value.length} proposals shown`, linked: kpis.linked_proposals ?? 0,
    approved: formatMoney(kpis.approved_budget), disbursed: formatMoney(kpis.disbursed_budget),
    bur: formatPercent(kpis.overall_bur), risks: kpis.high_delayed_risks ?? 0,
    ethics: formatPercent(kpis.ethics_cleared_pct), lgu: `${kpis.lgu_policy_adopted_count ?? 0} KPI · ${kpis.lgu_policy_adopted_all_count ?? 0} all records`,
    groups: `${plan.value.committees.length} committees · ${plan.value.alignment.length} objectives`,
    benchmark: formatMoney(planTotals.value.benchmark), charts: '2 live analytical views',
  }
})
const formatPercent = value => `${(Number(value || 0) * 100).toFixed(1)}%`

watch(() => [filters.search, filters.committee, filters.risk], () => { page.value = 1 })
async function load() {
  loading.value = true; error.value = ''
  try {
    const [proposals, metadata, operationalPlan] = await Promise.all([api('/proposals'), api('/meta'), api('/admin/plan')])
    records.value = proposals.proposals; meta.value = metadata; plan.value = operationalPlan
  } catch (requestError) { error.value = requestError.message } finally { loading.value = false }
}
onMounted(load)
function resetFilters() { Object.assign(filters, { search: '', committee: '', risk: '' }) }
function edit(item) { editing.value = item; formError.value = '' }
async function save(payload) {
  saving.value = true; formError.value = ''
  try {
    const result = await api(`/proposals/${editing.value.id}`, { method: 'PATCH', body: payload })
    notifySheetResult(notify, result, `${editing.value.id} budget and milestone details saved to Google Sheets.`, `${editing.value.id} updated.`)
    editing.value = null; await load()
  } catch (requestError) { formError.value = requestError.message } finally { saving.value = false }
}
function exportRecords() {
  downloadCsv('cmi-milestones-budget.csv', filtered.value.map(item => ({
    Project_ID: item.id, Approved_Budget_PHP: item.approved_budget ?? '', Total_Obligated_PHP: item.obligated_budget ?? '',
    Total_Disbursed_PHP: item.disbursed_budget ?? '', Disbursement_Rate_Pct: item.disbursement_rate === null ? '' : Math.round(item.disbursement_rate * 1000) / 10,
    Start_Date: item.start_date, Target_Completion_Date: item.target_date, Days_Elapsed: item.days_elapsed ?? '', Risk_Status: item.risk_status,
  })))
  notify(`${filtered.value.length} milestone records exported with all nine workbook fields.`)
}
function exportPlan() {
  const committeeView = planView.value === 'committees'
  const rows = (committeeView ? visibleCommitteePlans.value : visibleObjectivePlans.value).map(item => ({
    SO_Code: item.code,
    MHRDC_Strategic_Objective: committeeView ? `Committee Benchmark: ${item.committee}` : `${item.code}: ${item.name}`,
    Lead_Committee: item.committee, Programs_Count: item.planned,
    Consortium_Budget_Benchmark_PHP: item.benchmark, Key_Strategic_Focus: item.focus,
    Linked_Proposals: item.current, CMI_Approved_Budget_PHP: item.approved_budget,
    CMI_Disbursed_PHP: item.disbursed_budget, CMI_BUR_Pct: Math.round(Number(item.bur || 0) * 1000) / 10,
    Benchmark_High_Risks: committeeView ? item.high_risks : '', Actual_High_Delayed_Risks: committeeView ? item.actual_high_risks : '',
  }))
  downloadCsv(`cmi-operational-plan-${planView.value}.csv`, rows)
  notify(`${rows.length} populated operational-plan rows exported.`)
}
</script>

<template>
  <div class="records-page budget-page">
    <section class="records-intro"><div><span class="eyebrow">MILESTONES & FINANCIAL STEWARDSHIP</span><h2>Budget & milestones</h2><p>Manage all nine fields from the workbook’s budget sheet: approved, obligated, disbursed, BUR, timeline, elapsed days, and project risk.</p></div><button class="button button-secondary" :disabled="!filtered.length" @click="exportRecords"><Download :size="17" /> Export budget CSV</button></section>
    <section class="budget-plan-hero">
      <div><span class="eyebrow">POPULATED WORKBOOK DATA · OPERATIONAL PLAN</span><h3>{{ formatMoney(planTotals.benchmark) }} in committee budget benchmarks.</h3><p>The replacement workbook contains both populated project actuals and separate operational-plan allotments. Both are visible here with their original meanings preserved.</p></div>
      <dl><div><dt>Planned programs</dt><dd>{{ planTotals.planned }}</dd></div><div><dt>Benchmark high risks</dt><dd>{{ planTotals.risks }}</dd></div><div><dt>Linked proposals</dt><dd>{{ planTotals.linked }}</dd></div></dl>
    </section>
    <section class="metric-grid compact-metrics"><article><div class="metric-icon green"><WalletCards /></div><span>Approved project actual</span><strong class="financial-metric" :class="{ 'unreported-metric': !totals.approvedReported }">{{ totals.approvedReported ? formatMoney(totals.approved) : 'Not reported' }}</strong><p>{{ totals.approvedReported }} of {{ filtered.length }} filtered projects have approved actuals</p></article><article><div class="metric-icon blue"><WalletCards /></div><span>Obligated project actual</span><strong class="financial-metric" :class="{ 'unreported-metric': !totals.obligatedReported }">{{ totals.obligatedReported ? formatMoney(totals.obligated) : 'Not reported' }}</strong><p>{{ totals.obligatedReported }} of {{ filtered.length }} filtered projects have obligation actuals</p></article><article><div class="metric-icon violet"><WalletCards /></div><span>Disbursed project actual</span><strong class="financial-metric" :class="{ 'unreported-metric': !totals.disbursedReported }">{{ totals.disbursedReported ? formatMoney(totals.disbursed) : 'Not reported' }}</strong><p>Overall BUR {{ totals.approvedReported ? formatPercent(overallBur) : 'not available' }}</p></article><article><div class="metric-icon amber"><AlertTriangle /></div><span>High / delayed risk</span><strong :class="{ 'unreported-metric': !totals.riskReported }">{{ totals.riskReported ? totals.risks : 'Not assessed' }}</strong><p>{{ totals.riskReported }} of {{ filtered.length }} filtered projects have risk statuses</p></article></section>
    <div class="integrity-banner"><ShieldCheck :size="20" /><p><strong>Authoritative populated snapshot:</strong> all 49 project rows now include approved, obligated, disbursed, timeline, BUR, and risk data. The ₱4,551,000 plan benchmark remains separate from project actuals.</p></div>

    <details v-if="reconciliation" class="panel source-reconciliation">
      <summary><span><AlertTriangle :size="19" /><span><span class="eyebrow">SOURCE RECONCILIATION</span><strong>Workbook grouped totals differ from direct project sums</strong></span></span><span>View audit</span></summary>
      <p>The portal calculates groups from raw proposal-to-milestone joins. It does not silently reuse the workbook’s inconsistent grouped outputs.</p>
      <div class="reconciliation-grid"><article><span>Direct milestone rows · authoritative KPI</span><strong>{{ formatMoney(reconciliation.sourceHeadline.approved) }}</strong><small>{{ formatMoney(reconciliation.sourceHeadline.disbursed) }} disbursed · {{ formatPercent(reconciliation.sourceHeadline.bur) }} BUR</small></article><article><span>Source committee “Total” cell</span><strong>{{ formatMoney(reconciliation.sourceCommitteeTotal.approved) }}</strong><small>{{ formatMoney(reconciliation.sourceCommitteeTotal.disbursed) }} disbursed · not used as project actuals</small></article><article><span>Source objective rows · summed</span><strong>{{ formatMoney(reconciliation.sourceObjectiveTotal.approved) }}</strong><small>{{ formatMoney(reconciliation.sourceObjectiveTotal.disbursed) }} disbursed · not used as project actuals</small></article><article><span>LGU adoption range distinction</span><strong>{{ reconciliation.sourceHeadline.lguFirst49 }} KPI / {{ reconciliation.fullCompliance.lguAdopted }} full table</strong><small>Source E2:E50 versus all {{ reconciliation.fullCompliance.records }} compliance records</small></article></div>
    </details>

    <section class="panel budget-reference-panel">
      <header class="panel-heading"><div><span class="eyebrow">REF_MHRDC_OPERATIONAL_PLAN · 14 POPULATED ROWS</span><h3>Operational budget references</h3><p>View the same plan data by its five committee rows or nine strategic-objective rows. These are two groupings of the plan, not amounts to add together.</p></div><Database :size="21" /></header>
      <div class="budget-reference-toolbar"><div class="segmented-control" aria-label="Operational plan grouping"><button :class="{ active: planView === 'committees' }" @click="planView = 'committees'"><BarChart3 :size="15" /> Committees · 5</button><button :class="{ active: planView === 'objectives' }" @click="planView = 'objectives'"><Target :size="15" /> Objectives · 9</button></div><button class="button button-secondary button-small" :disabled="!activePlanRows.length" @click="exportPlan"><Download :size="15" /> Export plan CSV</button></div>
      <div class="data-table-wrap"><table class="data-table budget-reference-table"><thead><tr><th>Plan reference</th><th>Lead committee</th><th>Programs / linked</th><th>Allotted benchmark</th><th>Risk reference</th><th>Project actuals / BUR</th></tr></thead><tbody><tr v-for="item in activePlanRows" :key="item.code"><td data-label="Plan reference"><strong class="table-primary">{{ item.referenceName }}</strong><span class="table-secondary reference-code">{{ item.code }} · {{ item.focus }}</span></td><td data-label="Lead committee">{{ item.committee }}</td><td data-label="Programs / linked"><strong class="table-primary">{{ item.planned }} planned</strong><span class="table-secondary">{{ item.current }} linked proposals</span></td><td data-label="Allotted benchmark"><strong class="reference-money">{{ formatMoney(item.benchmark) }}</strong></td><td data-label="Risk reference"><template v-if="item.committeeView"><strong class="table-primary">{{ item.high_risks }} benchmark high risks</strong><span class="table-secondary">{{ item.actual_high_risks }} actual high/delayed</span></template><span v-else class="table-secondary">Objective row · no risk benchmark</span></td><td data-label="Project actuals / BUR"><strong class="table-primary">{{ formatMoney(item.approved_budget) }} approved</strong><span class="table-secondary">{{ formatMoney(item.disbursed_budget) }} disbursed · BUR {{ formatPercent(item.bur) }}</span></td></tr></tbody><tfoot><tr><td colspan="3">{{ activePlanRows.length }} visible {{ planView === 'committees' ? 'committee' : 'strategic-objective' }} reference rows</td><td>{{ formatMoney(activePlanBenchmark) }}</td><td colspan="2">Plan benchmark total</td></tr></tfoot></table></div>
    </section>

    <section class="panel records-panel">
      <div class="records-toolbar"><label class="table-search"><Search :size="18" /><input v-model="filters.search" type="search" placeholder="Search project, investigator, institution…" aria-label="Search budget records" /><button v-if="filters.search" aria-label="Clear budget search" @click="filters.search = ''"><X :size="15" /></button></label><label class="filter-select"><select v-model="filters.committee" aria-label="Filter budget by committee"><option value="">All committees</option><option v-for="item in meta.committees" :key="item.committee" :value="item.committee">{{ item.committee }}</option></select><ChevronDown :size="15" /></label><label class="filter-select"><select v-model="filters.risk" aria-label="Filter by risk"><option value="">All risk statuses</option><option>High</option><option>Delayed</option><option>At Risk</option><option>Low</option><option>Moderate</option><option>On Track</option><option>Not assessed</option></select><ChevronDown :size="15" /></label></div>
      <div class="table-result-line"><span>Showing <strong>{{ paginated.length }}</strong> of {{ filtered.length }} milestone records</span><button v-if="filters.search || filters.committee || filters.risk" @click="resetFilters">Reset filters</button></div>
      <div v-if="loading" class="page-loading compact"><span class="spinner dark"></span><p>Loading budget and milestone records…</p></div><div v-else-if="error" class="page-error compact"><p>{{ error }}</p><button class="button button-secondary" @click="load">Try again</button></div>
      <div v-else-if="paginated.length" class="data-table-wrap"><table class="data-table budget-table"><thead><tr><th>Project</th><th>Approved</th><th>Obligated</th><th>Disbursed / BUR</th><th>Timeline / elapsed</th><th>Risk</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody><tr v-for="item in paginated" :key="item.id"><td data-label="Project"><strong class="table-primary">{{ item.title }}</strong><span class="table-secondary">{{ item.id }} · {{ item.committee }}</span></td><td data-label="Approved"><span class="table-money">{{ item.approved_budget === null ? 'Not reported' : formatMoney(item.approved_budget) }}</span></td><td data-label="Obligated"><span class="table-money">{{ item.obligated_budget === null ? 'Not reported' : formatMoney(item.obligated_budget) }}</span></td><td data-label="Disbursed / BUR"><strong class="table-primary">{{ item.disbursed_budget === null ? 'Not reported' : formatMoney(item.disbursed_budget) }}</strong><span class="table-secondary">BUR {{ item.disbursement_rate === null ? 'not available' : formatPercent(item.disbursement_rate) }}</span></td><td data-label="Timeline / elapsed"><span class="table-primary date-range"><CalendarDays :size="13" />{{ item.start_date || 'No start' }} → {{ item.target_date || 'No target' }}</span><span class="table-secondary">{{ item.days_elapsed === null ? 'Elapsed days not available' : `${item.days_elapsed} days elapsed` }}</span></td><td data-label="Risk"><span class="risk-label" :class="{ alert: /high|delayed/i.test(item.risk_status || '') }">{{ item.risk_status || 'Not assessed' }}</span></td><td><div class="table-actions"><RouterLink class="row-action" :to="`/portal/proposals?open=${item.id}`" aria-label="View full proposal"><Eye :size="16" /></RouterLink><button class="row-action" aria-label="Edit budget and milestones" @click="edit(item)"><Pencil :size="16" /></button></div></td></tr></tbody></table></div>
      <div v-else class="table-empty"><WalletCards :size="38" /><h3>No milestone records match</h3><p>Reset the filters to return to the complete budget portfolio.</p><button class="button button-secondary" @click="resetFilters">Clear filters</button></div>
      <footer v-if="pageCount > 1" class="table-pagination"><span>Page {{ page }} of {{ pageCount }}</span><div><button :disabled="page <= 1" aria-label="Previous budget page" @click="page--"><ChevronLeft :size="17" /></button><button v-for="number in pageCount" :key="number" :class="{ active: number === page }" @click="page = number">{{ number }}</button><button :disabled="page >= pageCount" aria-label="Next budget page" @click="page++"><ChevronRight :size="17" /></button></div></footer>
    </section>

    <details class="panel workbook-formula-center" open>
      <summary><span><Calculator :size="20" /><span><span class="eyebrow">FUNCTIONS · COMPUTATIONS · FORMULAS</span><strong>Workbook formula center</strong></span></span><span>{{ formulaDefinitions.length }} live rules</span></summary>
      <p class="formula-intro">Each source formula is paired with its application equivalent and current result. These are live portal calculations—not an embedded spreadsheet.</p>
      <div class="data-table-wrap"><table class="data-table formula-table"><thead><tr><th>Workbook function</th><th>Source formula / range</th><th>Live application rule</th><th>Current result</th></tr></thead><tbody><tr v-for="formula in formulaDefinitions" :key="formula.name"><td data-label="Workbook function"><strong class="table-primary">{{ formula.name }}</strong><span class="table-secondary formula-sheet">{{ formula.sheet }}</span></td><td data-label="Source formula"><code>{{ formula.source }}</code></td><td data-label="Live application rule">{{ formula.rule }}</td><td data-label="Current result"><strong class="formula-result">{{ formulaLiveValues[formula.valueKey] }}</strong></td></tr></tbody></table></div>
    </details>
    <ModalDialog v-if="editing" :title="`Budget & milestones · ${editing.id}`" :eyebrow="editing.title" full @close="editing = null"><ProposalForm :proposal="editing" :saving="saving" :server-error="formError" @save="save" @cancel="editing = null" /></ModalDialog>
  </div>
</template>
