<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import {
  AlertTriangle, ArrowDownToLine, ArrowUpRight, Check, CheckCircle2, ChevronDown,
  CircleHelp, Database, FileJson, FileSpreadsheet, FileText, FolderOpen, Grid2X2,
  Import, Info, LayoutDashboard, Menu, Plus, Redo2, RotateCcw, Save, Search,
  Sheet, Trash2, Undo2, Upload, X,
} from 'lucide-vue-next'
import SpreadsheetGrid from '../components/SpreadsheetGrid.vue'
import {
  ANALYTICS, DASHBOARD, MILESTONES, PROPOSALS, RESEARCHERS, WORKBOOK_NAME,
  WORKBOOK_STORAGE_KEY, createSourceWorkbook, sheetConfig, sheetLabels, sheetNames,
} from '../data/workbook.js'
import { SOURCE_URL } from '../data/portfolio.js'
import { createEngine, loadSavedWorkbook, serializeEngine } from '../utils/formulaEngine.js'
import { exportActiveCsv, exportWorkbookBackup, exportWorkbookXlsx, importCsvIntoSheet } from '../utils/workbookExport.js'

const savedSheets = loadSavedWorkbook()
const preferredSheet = (() => {
  try { return localStorage.getItem('minsu-cmi-active-sheet') } catch { return null }
})()
const engine = shallowRef(createEngine(savedSheets || createSourceWorkbook()))
const grid = ref(null)
const gridVersion = ref(0)
const revision = ref(0)
const activeSheet = ref(sheetNames.includes(preferredSheet) ? preferredSheet : DASHBOARD)
const selection = ref({ address: 'A1', raw: '', display: '', isFormula: false, row: 0, column: 0 })
const formulaDraft = ref('')
const addressDraft = ref('A1')
const fileOpen = ref(false)
const searchInput = ref(null)
const searchQuery = ref('')
const saveState = ref(savedSheets ? 'Saved locally' : 'Source snapshot')
const lastSaved = ref('')
const exporting = ref(false)
const toast = ref(null)
const strictError = ref(null)
const helpOpen = ref(false)
const resetOpen = ref(false)
const csvConfirm = ref(null)
const jsonInput = ref(null)
const csvInput = ref(null)
let saveTimer
let toastTimer

const activeLabel = computed(() => sheetLabels[activeSheet.value])
const canEditRows = computed(() => activeSheet.value !== DASHBOARD)
const stats = computed(() => {
  revision.value
  const analyticsId = engine.value.getSheetId(ANALYTICS)
  const proposalCount = engine.value.getCellValue({ sheet: analyticsId, row: 1, col: 1 })
  const researcherValues = engine.value.getSheetValues(engine.value.getSheetId(RESEARCHERS))
  const researcherCount = researcherValues.slice(1).filter(row => row[0]).length
  return { proposalCount, researcherCount }
})
const financialNote = computed(() => {
  if ([DASHBOARD, MILESTONES, ANALYTICS].includes(activeSheet.value)) return 'The replacement snapshot contains populated milestone actuals. Explicit zeroes are reported zeroes; grouped source discrepancies are reconciled in the portal.'
  if (activeSheet.value === PROPOSALS) return 'Dropdown cells warn on off-list typed values, matching the source validation behavior.'
  return 'Editable local working copy · automatic recalculation on change'
})

function notify(message, type = 'success') {
  toast.value = { message, type }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = null }, 4600)
}

function persist(immediate = false) {
  clearTimeout(saveTimer)
  saveState.value = 'Saving…'
  const save = () => {
    try {
      const savedAt = new Date().toISOString()
      localStorage.setItem(WORKBOOK_STORAGE_KEY, JSON.stringify({ version: 1, savedAt, sheets: serializeEngine(engine.value) }))
      saveState.value = 'Saved locally'
      lastSaved.value = savedAt
    } catch {
      saveState.value = 'Storage unavailable'
      notify('This browser could not save the workbook. Download a JSON backup to keep your edits.', 'error')
    }
  }
  if (immediate) save()
  else saveTimer = setTimeout(save, 550)
}

function onWorkbookChange() {
  revision.value += 1
  persist()
}

function switchSheet(name) {
  activeSheet.value = name
  try { localStorage.setItem('minsu-cmi-active-sheet', name) } catch { /* Cell persistence reports storage errors separately. */ }
  searchQuery.value = ''
  fileOpen.value = false
  nextTick(() => grid.value?.find(''))
}

function onSelection(cell) {
  selection.value = cell
  formulaDraft.value = cell.raw
  addressDraft.value = cell.address
}

function commitFormula() {
  grid.value?.setSelectedCell(formulaDraft.value)
}

function goToAddress() {
  if (!grid.value?.selectAddress(addressDraft.value)) notify('Enter a valid cell reference in this sheet, such as B2.', 'error')
}

function runSearch() {
  const count = grid.value?.find(searchQuery.value) || 0
  if (searchQuery.value.trim()) notify(count ? `${count} matching cell${count === 1 ? '' : 's'} found in ${activeLabel.value}.` : 'No matching cells in this sheet.', count ? 'success' : 'info')
}

function addRow() {
  if (grid.value?.addRow()) {
    notify(`Row added in ${activeLabel.value}. Linked formulas and references were recalculated.`)
    persist()
  }
}

function removeRow() {
  if (grid.value?.removeRow()) {
    notify('Selected row removed. Undo is available from the toolbar.', 'info')
    persist()
  }
}

function validationWarning(warnings) {
  const first = warnings[0]
  notify(`${first.label}: “${first.value}” is outside the dropdown list. The value was kept with a warning, as in the source sheet.`, 'warning')
}

async function downloadXlsx() {
  fileOpen.value = false
  exporting.value = true
  try {
    persist(true)
    await exportWorkbookXlsx(engine.value)
    notify('Seven-sheet XLSX exported with formulas and source-style headers.')
  } catch (error) {
    console.error(error)
    notify(`XLSX export failed: ${error.message}`, 'error')
  } finally {
    exporting.value = false
  }
}

function downloadCsv() {
  fileOpen.value = false
  exportActiveCsv(engine.value, activeSheet.value)
  notify(`${activeLabel.value} exported as displayed-value CSV.`)
}

function downloadBackup() {
  fileOpen.value = false
  exportWorkbookBackup(engine.value, serializeEngine(engine.value))
  notify('Editable workbook backup downloaded. Restore it through File → Import backup.')
}

async function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('The file could not be read.'))
    reader.readAsText(file)
  })
}

function rebuildWorkbook(sheets, message) {
  engine.value = createEngine(sheets)
  gridVersion.value += 1
  revision.value += 1
  persist(true)
  notify(message)
}

async function importBackup(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  fileOpen.value = false
  if (!file) return
  try {
    const parsed = JSON.parse(await readFile(file))
    if (parsed.version !== 1 || !parsed.sheets || !sheetNames.every(name => Array.isArray(parsed.sheets[name]))) throw new Error('Choose a backup created by this workbook website.')
    rebuildWorkbook(parsed.sheets, 'Workbook backup restored. All seven sheets and formulas are active.')
  } catch (error) {
    notify(error.message || 'The backup could not be imported.', 'error')
  }
}

async function importCsv(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  fileOpen.value = false
  if (!file) return
  try {
    const rows = importCsvIntoSheet((await readFile(file)).replace(/^\uFEFF/, ''), activeSheet.value)
    csvConfirm.value = { rows, fileName: file.name }
  } catch (error) {
    notify(error.message, 'error')
  }
}

function confirmCsvImport() {
  const sheets = serializeEngine(engine.value)
  sheets[activeSheet.value] = csvConfirm.value.rows
  const name = activeLabel.value
  csvConfirm.value = null
  rebuildWorkbook(sheets, `${name} replaced from CSV. Other tabs recalculated from the imported values.`)
}

function resetWorkbook() {
  resetOpen.value = false
  localStorage.removeItem(WORKBOOK_STORAGE_KEY)
  activeSheet.value = DASHBOARD
  rebuildWorkbook(createSourceWorkbook(), 'Verified source snapshot restored across all seven sheets.')
}

function focusSearch() {
  nextTick(() => searchInput.value?.focus())
}

function onKey(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    persist(true)
    notify('All workbook edits are saved in this browser.')
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && !event.shiftKey) {
    event.preventDefault()
    focusSearch()
  }
  if (event.key === 'Escape') {
    fileOpen.value = false
    helpOpen.value = false
    strictError.value = null
    csvConfirm.value = null
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('beforeunload', persist)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('beforeunload', persist)
  clearTimeout(saveTimer)
  clearTimeout(toastTimer)
  persist(true)
})
</script>

<template>
  <div class="workbook-shell">
    <header class="workbook-header">
      <div class="workbook-identity">
        <span class="workbook-logo" aria-hidden="true"><Grid2X2 :size="23" /></span>
        <div>
          <div class="workbook-title-line"><h1>{{ WORKBOOK_NAME }}</h1><span class="working-copy-badge">Editable working copy</span></div>
          <p>Research portfolio · seven linked worksheets · MIMAROPA</p>
        </div>
      </div>
      <div class="workbook-header-actions">
        <span class="save-indicator" :class="{ saving: saveState === 'Saving…' }"><span /><span class="save-label">{{ saveState }}</span></span>
        <a class="workbook-button source-button" :href="SOURCE_URL" target="_blank" rel="noreferrer"><Database :size="16" /><span>Original sheet</span><ArrowUpRight :size="13" /></a>
        <a class="workbook-button portfolio-button" href="#portfolio"><LayoutDashboard :size="16" /><span>Portfolio view</span></a>
      </div>
    </header>

    <section class="workbook-menubar" aria-label="Workbook toolbar">
      <div class="file-menu-wrap">
        <button class="menu-trigger" :aria-expanded="fileOpen" @click="fileOpen = !fileOpen"><Menu :size="16" /><span>File</span><ChevronDown :size="13" /></button>
        <button v-if="fileOpen" class="menu-dismiss" aria-label="Close file menu" @click="fileOpen = false" />
        <div v-if="fileOpen" class="file-dropdown">
          <div class="file-menu-caption">WORKBOOK</div>
          <button @click="downloadXlsx"><FileSpreadsheet :size="17" /><span><strong>Export Excel workbook</strong><small>All 7 sheets · formulas included</small></span><ArrowDownToLine :size="15" /></button>
          <button @click="downloadCsv"><FileText :size="17" /><span><strong>Export active sheet as CSV</strong><small>{{ activeLabel }} · displayed values</small></span></button>
          <button @click="downloadBackup"><FileJson :size="17" /><span><strong>Download editable backup</strong><small>JSON · values and formulas</small></span></button>
          <div class="menu-separator" />
          <button @click="jsonInput.click(); fileOpen = false"><Upload :size="17" /><span><strong>Import workbook backup</strong><small>Restore a local JSON backup</small></span></button>
          <button @click="csvInput.click(); fileOpen = false"><Import :size="17" /><span><strong>Import CSV into active tab</strong><small>Replaces {{ activeLabel }}</small></span></button>
          <div class="menu-separator" />
          <button class="danger-menu-item" @click="resetOpen = true; fileOpen = false"><RotateCcw :size="17" /><span><strong>Restore source snapshot</strong><small>Discards local workbook edits</small></span></button>
        </div>
      </div>
      <span class="toolbar-divider" />
      <button class="tool-button" title="Undo (Ctrl+Z)" @click="grid?.undo()"><Undo2 :size="17" /><span>Undo</span></button>
      <button class="tool-button" title="Redo (Ctrl+Y)" @click="grid?.redo()"><Redo2 :size="17" /><span>Redo</span></button>
      <span class="toolbar-divider" />
      <button class="tool-button" :disabled="!canEditRows" title="Insert row" @click="addRow"><Plus :size="17" /><span>Insert row</span></button>
      <button class="tool-button" :disabled="!canEditRows" title="Delete selected row" @click="removeRow"><Trash2 :size="16" /><span>Delete row</span></button>
      <span class="toolbar-divider optional-divider" />
      <form class="sheet-search" role="search" @submit.prevent="runSearch">
        <Search :size="15" />
        <input ref="searchInput" v-model="searchQuery" type="search" :placeholder="`Find in ${activeLabel}`" aria-label="Find in active sheet" @input="grid?.find(searchQuery)" @keydown.stop @keydown.enter.prevent="runSearch" />
        <kbd>Ctrl F</kbd>
      </form>
      <button class="tool-button help-button" title="Workbook guide" @click="helpOpen = true"><CircleHelp :size="17" /><span>Guide</span></button>
      <button class="export-main-button" :disabled="exporting" @click="downloadXlsx"><ArrowDownToLine :size="16" /><span>{{ exporting ? 'Preparing…' : 'Export' }}</span></button>
    </section>

    <div class="workbook-notice" :class="{ 'finance-notice': [DASHBOARD, MILESTONES, ANALYTICS].includes(activeSheet) }">
      <Info :size="14" /><span>{{ financialNote }}</span><button @click="helpOpen = true">How validation works</button>
    </div>

    <div class="formula-toolbar">
      <form class="name-box" @submit.prevent="goToAddress"><input v-model="addressDraft" aria-label="Cell reference" spellcheck="false" @keydown.stop @keydown.enter.prevent="goToAddress" /></form>
      <span class="fx-mark" aria-hidden="true">ƒx</span>
      <form class="formula-input-wrap" @submit.prevent="commitFormula">
        <input v-model="formulaDraft" class="formula-input" aria-label="Formula or cell value" spellcheck="false" placeholder="Select a cell or enter a value / formula" @keydown.stop @keydown.enter.prevent="commitFormula" />
      </form>
      <button class="formula-commit" title="Commit cell value" @click="commitFormula"><Check :size="16" /><span>Apply</span></button>
    </div>

    <main class="grid-stage" :class="{ 'dashboard-stage': activeSheet === DASHBOARD }">
      <SpreadsheetGrid
        :key="`${activeSheet}-${gridVersion}`"
        ref="grid"
        :engine="engine"
        :active-sheet="activeSheet"
        @selection="onSelection"
        @change="onWorkbookChange"
        @structure="onWorkbookChange"
        @warning="validationWarning"
        @reject="strictError = $event"
      />
    </main>

    <nav class="sheet-tabs" aria-label="Workbook sheets">
      <button
        v-for="name in sheetNames"
        :key="name"
        class="sheet-tab"
        :class="{ active: activeSheet === name }"
        :aria-current="activeSheet === name ? 'page' : undefined"
        :title="name"
        @click="switchSheet(name)"
      >
        <Sheet :size="14" /><span>{{ sheetLabels[name] }}</span>
      </button>
    </nav>

    <footer class="workbook-statusbar">
      <span><span class="status-ready-dot" />Ready · {{ activeSheet }}!{{ selection.address }}</span>
      <span class="status-center">{{ stats.proposalCount }} linked proposals · {{ stats.researcherCount }} researchers · {{ sheetNames.length }} sheets</span>
      <span><CheckCircle2 :size="12" />Automatic recalculation</span>
    </footer>

    <input ref="jsonInput" type="file" accept=".json,application/json" hidden @change="importBackup" />
    <input ref="csvInput" type="file" accept=".csv,text/csv" hidden @change="importCsv" />

    <Transition name="toast">
      <div v-if="toast" class="workbook-toast" :class="`toast-${toast.type}`" role="status">
        <AlertTriangle v-if="toast.type === 'warning' || toast.type === 'error'" :size="18" />
        <Info v-else-if="toast.type === 'info'" :size="18" />
        <CheckCircle2 v-else :size="18" />
        <span>{{ toast.message }}</span><button aria-label="Dismiss notification" @click="toast = null"><X :size="16" /></button>
      </div>
    </Transition>

    <div v-if="strictError" class="workbook-modal-backdrop" @click.self="strictError = null">
      <section class="workbook-modal validation-modal" role="alertdialog" aria-modal="true" aria-labelledby="validation-title">
        <button class="modal-close" aria-label="Close validation message" @click="strictError = null"><X :size="19" /></button>
        <span class="validation-icon"><AlertTriangle :size="25" /></span>
        <p class="eyebrow">DATA VALIDATION</p>
        <h2 id="validation-title">Invalid input</h2>
        <p>The value <strong>“{{ strictError.value }}”</strong> is not valid for <strong>{{ strictError.label }}</strong> at {{ activeSheet }}!{{ String.fromCharCode(65 + strictError.column) }}{{ strictError.row + 1 }}.</p>
        <p class="modal-detail">The source cell uses a strict dropdown. Your previous value was restored.</p>
        <div class="allowed-values"><span v-for="option in strictError.options" :key="option">{{ option }}</span></div>
        <button class="modal-primary" @click="strictError = null">Got it</button>
      </section>
    </div>

    <div v-if="resetOpen" class="workbook-modal-backdrop" @click.self="resetOpen = false">
      <section class="workbook-modal" role="dialog" aria-modal="true" aria-labelledby="reset-title">
        <button class="modal-close" aria-label="Close reset confirmation" @click="resetOpen = false"><X :size="19" /></button>
        <span class="modal-symbol warning-symbol"><RotateCcw :size="24" /></span>
        <p class="eyebrow">RESTORE VERIFIED DATA</p><h2 id="reset-title">Discard local workbook edits?</h2>
        <p>This restores every authoritative source value, formula, filter, and populated financial cell across all seven tabs. Download a backup first if you want to keep your working copy.</p>
        <div class="modal-actions"><button class="modal-secondary" @click="resetOpen = false">Cancel</button><button class="modal-danger" @click="resetWorkbook">Restore source</button></div>
      </section>
    </div>

    <div v-if="csvConfirm" class="workbook-modal-backdrop" @click.self="csvConfirm = null">
      <section class="workbook-modal" role="dialog" aria-modal="true" aria-labelledby="csv-title">
        <button class="modal-close" aria-label="Close CSV import confirmation" @click="csvConfirm = null"><X :size="19" /></button>
        <span class="modal-symbol"><Import :size="24" /></span>
        <p class="eyebrow">CSV IMPORT</p><h2 id="csv-title">Replace {{ activeLabel }}?</h2>
        <p><strong>{{ csvConfirm.fileName }}</strong> contains {{ csvConfirm.rows.length }} rows. It will replace this tab, including any formulas in it. The other six tabs remain and will recalculate.</p>
        <p class="modal-detail">CSV carries values, not Google Sheets formulas. Use a JSON backup for lossless formula restoration.</p>
        <div class="modal-actions"><button class="modal-secondary" @click="csvConfirm = null">Cancel</button><button class="modal-primary" @click="confirmCsvImport">Import and recalculate</button></div>
      </section>
    </div>

    <div v-if="helpOpen" class="workbook-modal-backdrop" @click.self="helpOpen = false">
      <section class="workbook-modal guide-modal" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <button class="modal-close" aria-label="Close workbook guide" @click="helpOpen = false"><X :size="19" /></button>
        <p class="eyebrow">WORKBOOK GUIDE</p><h2 id="guide-title">A spreadsheet, not a static dashboard.</h2>
        <div class="guide-grid">
          <div><span>01</span><h3>Edit & calculate</h3><p>Double-click a cell or type in the formula bar. Use formulas such as <code>=SUM(B2:B10)</code>, <code>=IFERROR(D2/B2,0)</code>, and cross-sheet references.</p></div>
          <div><span>02</span><h3>Navigate</h3><p>Use all seven tabs, arrow keys, Tab, Enter, Ctrl/Cmd+C/V, Ctrl/Cmd+Z, right-click menus, and the name box to jump to a cell.</p></div>
          <div><span>03</span><h3>Validation</h3><p>Dashboard filters reject off-list input. Table dropdowns keep off-list typed input with a warning, matching the source’s non-strict validation.</p></div>
          <div><span>04</span><h3>Save & export</h3><p>Edits autosave only in this browser. Export XLSX for seven formula-aware sheets, CSV for active-tab values, or JSON for a restorable working copy.</p></div>
        </div>
        <div class="source-quirk"><Info :size="17" /><p><strong>Source fidelity notes.</strong> The original SO dropdown splits SO2 and SO5 at commas into separate options; those entries are intentionally preserved. Operational-plan budgets are benchmarks, separate from project approved/disbursed actuals.</p></div>
        <p class="guide-local-note"><Save :size="15" />No changes are written back to the connected Google Sheet.</p>
      </section>
    </div>
  </div>
</template>
