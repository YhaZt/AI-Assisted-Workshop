<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { BarChart3, CheckCircle2, Database, Network, Pencil, Target, Users, WalletCards } from 'lucide-vue-next'
import ModalDialog from '../components/ModalDialog.vue'
import { api, formatMoney, notifySheetResult } from '../lib/api.js'
import { notify } from '../lib/toast.js'

const alignment = ref([])
const committees = ref([])
const workbook = ref({ sheets: [], sourceNotes: [], kpis: {} })
const loading = ref(true)
const error = ref('')
const editing = ref(null)
const editingCommittee = ref(null)
const saving = ref(false)
const formError = ref('')
const form = reactive({})
const committeeForm = reactive({})
const totalCurrent = computed(() => alignment.value.reduce((sum, item) => sum + item.current, 0))
const totalPlanned = computed(() => alignment.value.reduce((sum, item) => sum + item.planned, 0))
const totalBenchmark = computed(() => alignment.value.reduce((sum, item) => sum + item.benchmark, 0))
const committeeBenchmark = computed(() => committees.value.reduce((sum, item) => sum + item.benchmark, 0))
const formatPercent = value => `${(Number(value || 0) * 100).toFixed(1)}%`

async function load() {
  loading.value = true; error.value = ''
  try {
    const data = await api('/admin/plan')
    alignment.value = data.alignment; committees.value = data.committees; workbook.value = data.workbook
  } catch (requestError) { error.value = requestError.message } finally { loading.value = false }
}
onMounted(load)
function edit(item) {
  editing.value = item
  Object.assign(form, { name: item.name, committee: item.committee, planned: item.planned, benchmark: item.benchmark, focus: item.focus })
  formError.value = ''
}
function editCommittee(item) {
  editingCommittee.value = item
  Object.assign(committeeForm, { name: item.name, planned: item.planned, benchmark: item.benchmark, high_risks: item.high_risks, focus: item.focus })
  formError.value = ''
}
async function save() {
  saving.value = true; formError.value = ''
  try {
    const result = await api(`/admin/objectives/${editing.value.code}`, { method: 'PATCH', body: { ...form } })
    notifySheetResult(notify, result, `${editing.value.code} updated in Google Sheets.`, `${editing.value.code} updated.`)
    editing.value = null; await load()
  } catch (requestError) { formError.value = requestError.message } finally { saving.value = false }
}
async function saveCommittee() {
  saving.value = true; formError.value = ''
  try {
    const result = await api(`/admin/committees/${editingCommittee.value.code}`, { method: 'PATCH', body: { ...committeeForm } })
    notifySheetResult(notify, result, `${editingCommittee.value.committee} benchmark updated in Google Sheets.`, `${editingCommittee.value.committee} benchmark updated.`)
    editingCommittee.value = null; await load()
  } catch (requestError) { formError.value = requestError.message } finally { saving.value = false }
}
</script>

<template>
  <div class="records-page strategy-admin-page">
    <section class="records-intro"><div><span class="eyebrow">MHRDC 2026–2027</span><h2>Strategic operational plan</h2><p>All 14 reference rows: nine strategic objectives and five committee benchmarks, connected to live proposal finances and risk.</p></div><span class="plan-badge"><Network :size="17" /> 9 objectives + 5 committees</span></section>
    <section class="strategy-hero-panel"><div><span class="eyebrow">REGIONAL ALIGNMENT</span><h3>{{ totalCurrent }} proposal links across the operational plan.</h3><p>Current counts and financial actuals come directly from proposal records. Planned programs, budget benchmarks, and benchmark risk counts remain plan-level targets.</p></div><dl><div><dt>Linked proposals</dt><dd>{{ totalCurrent }}</dd></div><div><dt>Planned programs</dt><dd>{{ totalPlanned }}</dd></div><div><dt>Plan benchmark</dt><dd>{{ formatMoney(totalBenchmark) }}</dd></div></dl></section>
    <div v-if="loading" class="page-loading compact"><span class="spinner dark"></span><p>Loading operational plan…</p></div><div v-else-if="error" class="page-error compact"><p>{{ error }}</p><button class="button button-secondary" @click="load">Try again</button></div>
    <template v-else>
      <section class="objective-admin-grid"><article v-for="item in alignment" :key="item.code" class="objective-admin-card"><header><span>{{ item.code }}</span><button class="row-action" aria-label="Edit objective" @click="edit(item)"><Pencil :size="16" /></button></header><h3>{{ item.name }}</h3><p>{{ item.focus }}</p><div class="objective-counts"><div><strong>{{ item.current }}</strong><span>Linked proposals</span></div><div><strong>{{ item.planned }}</strong><span>Planned programs</span></div></div><div class="objective-progress"><div><i :style="{ width: `${Math.min(100, item.current / Math.max(1, item.planned) * 100)}%` }"></i></div><span>{{ item.planned ? `${Math.round(item.current / item.planned * 100)}% of planned count` : 'No planned program target' }}</span></div><div class="objective-finance"><span>Approved<strong>{{ formatMoney(item.approved_budget) }}</strong></span><span>Disbursed<strong>{{ formatMoney(item.disbursed_budget) }}</strong></span><span>BUR<strong>{{ formatPercent(item.bur) }}</strong></span></div><footer><span><Users :size="14" />{{ item.committee }}</span><strong>{{ item.benchmark ? formatMoney(item.benchmark) : 'No benchmark' }}</strong></footer></article></section>

      <section class="panel committee-panel"><header class="panel-heading"><div><span class="eyebrow">ACCOUNTABLE TEAMS · FIVE COMMITTEE REFERENCE ROWS</span><h3>Committee ownership, budgets & risk</h3></div><BarChart3 :size="20" /></header><div class="committee-admin-grid"><article v-for="(item, index) in committees" :key="item.code"><span class="committee-index">0{{ index + 1 }}</span><div><h4>{{ item.name }}</h4><p>{{ item.committee }} · {{ item.planned }} planned programs</p></div><strong>{{ item.current }}<small> linked</small></strong><span>{{ formatMoney(item.benchmark) }}</span><div class="committee-card-finance"><span>Approved <b>{{ formatMoney(item.approved_budget) }}</b></span><span>Disbursed <b>{{ formatMoney(item.disbursed_budget) }}</b></span><span>BUR <b>{{ formatPercent(item.bur) }}</b></span><span>Actual high/delayed <b>{{ item.actual_high_risks }}</b></span><span>Benchmark high risks <b>{{ item.high_risks }}</b></span></div><p class="committee-focus">{{ item.focus }}</p><button class="row-action committee-edit" aria-label="Edit committee benchmark" @click="editCommittee(item)"><Pencil :size="15" /></button></article></div><footer class="committee-total-line"><span>Total allotted committee benchmark</span><strong>{{ formatMoney(committeeBenchmark) }}</strong><span>17 benchmark high risks · {{ workbook.kpis.high_delayed_risks || 0 }} actual high/delayed</span></footer></section>

      <section class="panel workbook-coverage-panel"><header class="panel-heading"><div><span class="eyebrow">SOURCE WORKBOOK · EIGHT OF EIGHT SHEETS</span><h3>Workbook coverage ledger</h3></div><Database :size="20" /></header><div class="data-table-wrap"><table class="data-table workbook-table"><thead><tr><th>Sheet</th><th>Integrated portal area</th><th>Source coverage</th><th>Status</th></tr></thead><tbody><tr v-for="sheet in workbook.sheets" :key="sheet.name"><td data-label="Sheet"><strong class="table-primary">0{{ sheet.index }} · {{ sheet.name }}</strong><span class="table-secondary">{{ sheet.coverage }}</span></td><td data-label="Portal area">{{ sheet.area }}</td><td data-label="Coverage">{{ sheet.records }}</td><td data-label="Status"><span class="yes-no yes">Integrated</span></td></tr></tbody></table></div><details class="workbook-notes"><summary>Read the five source-integrity notes</summary><ul><li v-for="note in workbook.sourceNotes" :key="note">{{ note }}</li></ul></details></section>
      <div class="integrity-banner"><CheckCircle2 :size="20" /><p><strong>Financial definition:</strong> operational-plan and committee amounts are budget benchmarks. Approved, obligated, disbursed, BUR, and actual project risk come from milestone records and remain separate.</p></div>
    </template>

    <ModalDialog v-if="editing" :title="`${editing.code} · ${editing.name}`" eyebrow="EDIT STRATEGIC OBJECTIVE" @close="editing = null"><form id="objective-form" class="simple-form" @submit.prevent="save"><div v-if="formError" class="form-error">{{ formError }}</div><label class="field-group full-field"><span>Objective name <b>*</b></span><input v-model.trim="form.name" required /></label><label class="field-group full-field"><span>Accountable committee <b>*</b></span><select v-model="form.committee"><option v-for="item in committees" :key="item.code" :value="item.committee">{{ item.committee }}</option></select></label><div class="form-grid"><label class="field-group"><span>Planned program count</span><input v-model.number="form.planned" type="number" min="0" /></label><label class="field-group"><span>Budget benchmark (PHP)</span><input v-model.number="form.benchmark" type="number" min="0" step="1000" /></label></div><label class="field-group full-field"><span>Strategic focus</span><textarea v-model.trim="form.focus" rows="4"></textarea></label><p class="form-help"><Target :size="16" /> Existing proposals will follow the updated objective name and committee so their strategic links remain valid.</p></form><template #footer><button class="button button-secondary" @click="editing = null">Cancel</button><button class="button button-primary" type="submit" form="objective-form" :disabled="saving || !form.name || !form.committee">{{ saving ? 'Saving…' : 'Save objective' }}</button></template></ModalDialog>

    <ModalDialog v-if="editingCommittee" :title="editingCommittee.name" :eyebrow="`${editingCommittee.code} · ${editingCommittee.committee}`" @close="editingCommittee = null"><form id="committee-form" class="simple-form" @submit.prevent="saveCommittee"><div v-if="formError" class="form-error">{{ formError }}</div><label class="field-group full-field"><span>Committee name <b>*</b></span><input v-model.trim="committeeForm.name" required /></label><div class="form-grid"><label class="field-group"><span>Planned program count</span><input v-model.number="committeeForm.planned" type="number" min="0" /></label><label class="field-group"><span>Allotted budget benchmark (PHP)</span><input v-model.number="committeeForm.benchmark" type="number" min="0" step="1000" /></label><label class="field-group"><span>Benchmark high-risk count</span><input v-model.number="committeeForm.high_risks" type="number" min="0" /></label></div><label class="field-group full-field"><span>Committee focus / source label</span><textarea v-model.trim="committeeForm.focus" rows="3"></textarea></label><p class="form-help"><WalletCards :size="16" /> These are plan benchmarks. Live approved, disbursed, BUR, and actual risk counts are calculated separately from proposal milestones.</p></form><template #footer><button class="button button-secondary" @click="editingCommittee = null">Cancel</button><button class="button button-primary" type="submit" form="committee-form" :disabled="saving || !committeeForm.name">{{ saving ? 'Saving…' : 'Save committee benchmark' }}</button></template></ModalDialog>
  </div>
</template>
