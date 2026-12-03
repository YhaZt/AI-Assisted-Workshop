<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { FileCheck2, FileText, Info, Save, Send } from 'lucide-vue-next'
import { api } from '../lib/api.js'
import { session } from '../lib/session.js'

const props = defineProps({ proposal: Object, saving: Boolean, serverError: String })
const emit = defineEmits(['save', 'cancel'])
const meta = ref({ objectives: [], institutions: [], themes: [], statuses: [], ethicsStatuses: [] })
const loadingMeta = ref(true)
const form = reactive({})
const isAdmin = computed(() => session.user?.role === 'admin')
const isDraft = computed(() => !props.proposal || props.proposal.status === 'Draft')

watch(() => props.proposal, proposal => {
  Object.assign(form, {
    title: proposal?.title || '', abstract: proposal?.abstract || '',
    institution: proposal?.institution || session.user?.institution || '',
    investigator: proposal?.investigator || session.user?.name || '',
    theme: proposal?.theme || '', ethics: proposal?.ethics || 'In Review',
    objective: proposal?.objective || '', committee: proposal?.committee || '',
    initiative: proposal?.initiative || '', status: proposal?.status || 'Proposed',
    approved_budget: proposal?.approved_budget ?? '', obligated_budget: proposal?.obligated_budget ?? '',
    disbursed_budget: proposal?.disbursed_budget ?? '', risk_status: proposal?.risk_status || '',
    start_date: proposal?.start_date || '', target_date: proposal?.target_date || '',
    review_notes: proposal?.review_notes || '',
  })
}, { immediate: true })

onMounted(async () => {
  try { meta.value = await api('/meta') } finally { loadingMeta.value = false }
})
const selectedObjective = computed(() => meta.value.objectives.find(item => `${item.code}: ${item.name}` === form.objective))
function save(status) {
  emit('save', { ...form, status: status || form.status })
}
</script>

<template>
  <form class="proposal-form" @submit.prevent="save(isAdmin ? form.status : 'Proposed')">
    <div v-if="serverError" class="form-error" role="alert">{{ serverError }}</div>
    <section class="form-section"><div class="form-section-title"><span><FileText :size="18" /></span><div><h3>Research information</h3><p>Describe the work and its principal research ownership.</p></div></div>
      <div class="form-grid"><label class="field-group full-field"><span>Proposal title <b>*</b></span><input v-model.trim="form.title" minlength="8" maxlength="500" required placeholder="Enter a clear, descriptive research title" /><small>Use a title that communicates the subject and intended contribution.</small></label>
        <label class="field-group full-field"><span>Executive abstract <b>*</b></span><textarea v-model.trim="form.abstract" rows="6" maxlength="12000" :required="!isDraft" placeholder="Summarize the problem, methods, expected outcomes, and public value…"></textarea><small class="character-count">{{ form.abstract.length }} / 12,000 characters · minimum 30 to submit</small></label>
        <label class="field-group"><span>Lead institution <b>*</b></span><input v-model.trim="form.institution" list="proposal-institutions" required placeholder="Institution name" /><datalist id="proposal-institutions"><option v-for="item in meta.institutions" :key="item" :value="item" /></datalist></label>
        <label class="field-group"><span>Principal investigator <b>*</b></span><input v-model.trim="form.investigator" required placeholder="Lead researcher’s full name" /></label>
        <label class="field-group"><span>Research theme</span><input v-model.trim="form.theme" list="proposal-themes" placeholder="Select or enter a theme" /><datalist id="proposal-themes"><option v-for="item in meta.themes" :key="item" :value="item" /></datalist></label>
        <label class="field-group"><span>Ethics clearance</span><select v-model="form.ethics"><option v-for="item in meta.ethicsStatuses" :key="item">{{ item }}</option></select></label>
      </div>
    </section>

    <section class="form-section"><div class="form-section-title"><span><FileCheck2 :size="18" /></span><div><h3>Strategic alignment</h3><p>Connect the proposal to the MHRDC operational plan.</p></div></div>
      <div class="form-grid"><label class="field-group full-field"><span>Strategic objective <b>*</b></span><select v-model="form.objective" required><option value="" disabled>Select an objective</option><option v-for="item in meta.objectives" :key="item.code" :value="`${item.code}: ${item.name}`">{{ item.code }} · {{ item.name }}</option></select></label></div>
      <div v-if="selectedObjective" class="objective-guidance"><Info :size="18" /><div><strong>{{ selectedObjective.committee }}</strong><p>{{ selectedObjective.focus }}</p></div></div>
      <div class="form-grid"><label class="field-group full-field"><span>Strategic initiative / intended output</span><textarea v-model.trim="form.initiative" rows="2" maxlength="500" placeholder="Policy brief, training module, publication, facility, or other intended result"></textarea></label><label class="field-group"><span>Proposed start date</span><input v-model="form.start_date" type="date" /></label><label class="field-group"><span>Target completion</span><input v-model="form.target_date" type="date" :min="form.start_date || undefined" /></label></div>
    </section>

    <section v-if="isAdmin" class="form-section admin-form-section"><div class="form-section-title"><span><Save :size="18" /></span><div><h3>Administrative review</h3><p>These fields are visible only to administrators and the assigned researcher.</p></div></div>
      <div class="form-grid"><label class="field-group"><span>Project status</span><select v-model="form.status"><option v-for="item in meta.statuses" :key="item">{{ item }}</option></select></label><span></span><label class="field-group"><span>Approved budget (PHP)</span><input v-model="form.approved_budget" type="number" min="0" step="0.01" placeholder="Not yet reported" /></label><label class="field-group"><span>Total obligated (PHP)</span><input v-model="form.obligated_budget" type="number" min="0" step="0.01" placeholder="Not yet reported" /></label><label class="field-group"><span>Total disbursed (PHP)</span><input v-model="form.disbursed_budget" type="number" min="0" step="0.01" placeholder="Not yet reported" /></label><label class="field-group"><span>Risk status</span><input v-model.trim="form.risk_status" maxlength="120" list="risk-status-options" placeholder="Not yet assessed" /><datalist id="risk-status-options"><option value="Low"></option><option value="Moderate"></option><option value="High"></option><option value="Delayed"></option><option value="High / Delayed"></option><option value="On Track"></option></datalist><small>BUR and elapsed days are calculated automatically from the recorded values.</small></label><label class="field-group full-field"><span>Internal review notes</span><textarea v-model.trim="form.review_notes" rows="3" maxlength="5000" placeholder="Review feedback, conditions, committee notes, or implementation guidance"></textarea></label></div>
    </section>

    <footer class="proposal-form-actions"><button type="button" class="button button-secondary" :disabled="saving" @click="emit('cancel')">Cancel</button><div><button v-if="!isAdmin && isDraft" type="button" class="button button-secondary" :disabled="saving || !form.title || !form.institution || !form.investigator || !form.objective" @click="save('Draft')"><Save :size="16" /> Save draft</button><button class="button button-primary" type="submit" :disabled="saving || loadingMeta || !form.title || !form.institution || !form.investigator || !form.objective"><span v-if="saving" class="spinner"></span><Send v-else-if="!isAdmin" :size="16" /><Save v-else :size="16" />{{ saving ? 'Saving…' : (isAdmin ? (proposal ? 'Save changes' : 'Create proposal') : (proposal?.status === 'Proposed' ? 'Update submission' : 'Submit for review')) }}</button></div></footer>
  </form>
</template>
