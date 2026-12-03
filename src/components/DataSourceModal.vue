<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowUpRight, CheckCircle2, Database, Download, FileSpreadsheet, RotateCcw, Upload, X } from 'lucide-vue-next'
import { proposalsFromCsv } from '../utils/csv'
import { SOURCE_URL } from '../data/portfolio'

const props = defineProps({ count: Number, imported: Boolean, snapshotDate: String })
const emit = defineEmits(['close', 'import', 'export', 'reset'])
const fileInput = ref(null)
const dragging = ref(false)
const error = ref('')
const loading = ref(false)

async function readFile(file) {
  error.value = ''
  if (!file) return
  if (!file.name.toLowerCase().endsWith('.csv')) { error.value = 'Please choose a CSV file exported from Google Sheets.'; return }
  loading.value = true
  try {
    const items = proposalsFromCsv(await file.text())
    if (!items.length) throw new Error('No valid proposal rows were found.')
    emit('import', items)
  } catch (err) {
    error.value = err.message || 'This CSV could not be read.'
  } finally {
    loading.value = false
  }
}
const onDrop = event => { dragging.value = false; readFile(event.dataTransfer.files[0]) }
const onKey = event => { if (event.key === 'Escape') emit('close') }
onMounted(() => { document.body.classList.add('modal-open'); window.addEventListener('keydown', onKey) })
onBeforeUnmount(() => { document.body.classList.remove('modal-open'); window.removeEventListener('keydown', onKey) })
</script>

<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click="event => event.target === event.currentTarget && emit('close')">
      <section class="source-modal" role="dialog" aria-modal="true" aria-labelledby="source-title">
        <div class="modal-heading">
          <span class="modal-icon"><Database :size="23" /></span>
          <div><p class="eyebrow">Workbook connection</p><h2 id="source-title">Data & source</h2></div>
          <button class="icon-button" @click="emit('close')" aria-label="Close data source"><X :size="20" /></button>
        </div>

        <div class="source-status-card">
          <div><span class="live-dot" /><strong>{{ imported ? 'Local CSV snapshot active' : 'Verified workbook snapshot' }}</strong></div>
          <span>{{ count }} proposal records</span>
          <p>{{ imported ? 'Your imported data is stored only in this browser.' : `Read from Copy of MinSU CMI_GoogleSheetsMaster on ${snapshotDate}.` }}</p>
          <a :href="SOURCE_URL" target="_blank" rel="noreferrer">Open original Google Sheet <ArrowUpRight :size="15" /></a>
        </div>

        <div class="source-actions-grid">
          <button class="source-action" @click="emit('export')"><Download :size="20" /><span><strong>Export current data</strong><small>Download all {{ count }} proposals as CSV</small></span></button>
          <button v-if="imported" class="source-action" @click="emit('reset')"><RotateCcw :size="20" /><span><strong>Restore workbook snapshot</strong><small>Remove the local CSV import</small></span></button>
        </div>

        <div class="import-section">
          <div class="section-title-line"><div><h3>Refresh with a new CSV</h3><p>Google Sheets → File → Download → Comma-separated values</p></div><FileSpreadsheet :size="22" /></div>
          <div class="drop-zone" :class="{ dragging }" @dragover.prevent="dragging = true" @dragleave.prevent="dragging = false" @drop.prevent="onDrop">
            <Upload :size="24" />
            <strong>{{ loading ? 'Reading your file…' : 'Drop the proposal masterlist CSV here' }}</strong>
            <span>Requires Proposal_ID and Project_Title columns</span>
            <button class="button button-secondary button-small" :disabled="loading" @click="fileInput.click()">Choose CSV</button>
            <input ref="fileInput" hidden type="file" accept=".csv,text/csv" @change="event => readFile(event.target.files[0])" />
          </div>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <p class="privacy-note"><CheckCircle2 :size="14" /> The private sheet is never exposed. Imported data stays in local browser storage.</p>
        </div>

        <div class="coverage-note"><strong>Source coverage</strong><p>49 proposals · 49 populated milestones · 49 researcher profiles · 100 compliance records · 9 strategic objectives · 5 committee benchmarks. This is an authoritative local snapshot, not continuous synchronization.</p></div>
      </section>
    </div>
  </Teleport>
</template>
