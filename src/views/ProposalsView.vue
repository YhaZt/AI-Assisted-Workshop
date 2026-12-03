<script setup>
import { computed, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, ArrowUpDown, ArrowUpRight, ChevronDown, Download, FileSearch, FilterX, Search } from 'lucide-vue-next'
import { objectives } from '../data/portfolio'
import { ethicsTone, objectiveCode, objectiveName, shortCmi, statusTone } from '../utils/format'

const props = defineProps({ proposals: Array, filtered: Array, filters: Object, imported: Boolean })
const emit = defineEmits(['select', 'reset', 'export', 'source'])
const page = ref(1)
const perPage = 10
const sort = ref('id-asc')
const objectivesOptions = objectives.map(item => `${item.code}: ${item.name}`)
const institutions = computed(() => [...new Set(props.proposals.map(p => p.cmi).filter(Boolean))].sort())
const activeFilters = computed(() => Object.entries(props.filters).filter(([key, value]) => key === 'search' ? value : value !== 'All').length)
const sorted = computed(() => {
  const list = [...props.filtered]
  const collator = new Intl.Collator('en', { numeric: true })
  const normalizeId = value => value.replace(/[-_]/g, '')
  return list.sort((a, b) => {
    if (sort.value === 'id-desc') return collator.compare(normalizeId(b.id), normalizeId(a.id))
    if (sort.value === 'title') return collator.compare(a.title, b.title)
    if (sort.value === 'status') return collator.compare(a.status, b.status) || collator.compare(normalizeId(a.id), normalizeId(b.id))
    if (sort.value === 'cmi') return collator.compare(a.cmi, b.cmi) || collator.compare(normalizeId(a.id), normalizeId(b.id))
    return collator.compare(normalizeId(a.id), normalizeId(b.id))
  })
})
const totalPages = computed(() => Math.max(1, Math.ceil(sorted.value.length / perPage)))
const visible = computed(() => sorted.value.slice((page.value - 1) * perPage, page.value * perPage))
const startRow = computed(() => sorted.value.length ? (page.value - 1) * perPage + 1 : 0)
const endRow = computed(() => Math.min(page.value * perPage, sorted.value.length))
const pageNumbers = computed(() => {
  const pages = []
  const start = Math.max(1, Math.min(page.value - 2, totalPages.value - 4))
  for (let i = start; i <= Math.min(totalPages.value, start + 4); i += 1) pages.push(i)
  return pages
})
watch(() => [props.filtered, sort.value], () => { page.value = 1 }, { deep: true })
watch(totalPages, value => { if (page.value > value) page.value = value })
</script>

<template>
  <div class="view proposals-view">
    <section class="page-title-row">
      <div><p class="eyebrow"><span class="eyebrow-line" /> CMI master portfolio</p><h1>Proposal explorer</h1><p>Search, compare, and inspect every linked research proposal.</p></div>
      <div class="title-actions"><button class="button button-secondary" @click="emit('source')">Data source</button><button class="button button-primary" :disabled="!filtered.length" @click="emit('export')"><Download :size="16" /> Export <span class="desktop-only">filtered</span></button></div>
    </section>

    <section class="explorer-shell">
      <div class="explorer-toolbar">
        <label class="search-field"><Search :size="19" /><input v-model="filters.search" type="search" placeholder="Search title, ID, investigator, institution…" aria-label="Search proposals" /><kbd v-if="!filters.search">⌘ K</kbd><button v-else aria-label="Clear search" @click="filters.search = ''">×</button></label>
        <div class="result-count"><strong>{{ filtered.length }}</strong><span>of {{ proposals.length }} proposals</span></div>
      </div>
      <div class="filter-bar">
        <label><span>Status</span><div class="select-wrap"><select v-model="filters.status"><option>All</option><option>Ongoing</option><option>Completed</option><option>Proposed</option></select><ChevronDown :size="14" /></div></label>
        <label><span>Ethics</span><div class="select-wrap"><select v-model="filters.ethics"><option>All</option><option>Cleared</option><option>Exempted</option><option>In Review</option></select><ChevronDown :size="14" /></div></label>
        <label><span>Committee</span><div class="select-wrap"><select v-model="filters.committee"><option>All</option><option>RUC</option><option>CBC</option><option>REC</option><option>RDMC-TRB</option><option>Management Committee</option></select><ChevronDown :size="14" /></div></label>
        <label class="filter-objective"><span>Strategic objective</span><div class="select-wrap"><select v-model="filters.objective"><option>All</option><option v-for="item in objectivesOptions" :key="item" :value="item">{{ item }}</option></select><ChevronDown :size="14" /></div></label>
        <label><span>Institution</span><div class="select-wrap"><select v-model="filters.cmi"><option>All</option><option v-for="item in institutions" :key="item" :value="item">{{ shortCmi(item) }}</option></select><ChevronDown :size="14" /></div></label>
        <button v-if="activeFilters" class="clear-filters" @click="emit('reset')"><FilterX :size="16" /> Reset <span>{{ activeFilters }}</span></button>
      </div>

      <div v-if="visible.length" class="table-wrap">
        <table class="proposal-table">
          <thead><tr><th>Proposal</th><th>Lead institution</th><th>Alignment</th><th>Status</th><th>Ethics</th><th>Committee</th><th><span class="sr-only">Open</span></th></tr></thead>
          <tbody>
            <tr v-for="proposal in visible" :key="proposal.id" tabindex="0" @click="emit('select', proposal)" @keydown.enter="emit('select', proposal)">
              <td><div class="proposal-title-cell"><span class="mono-id">{{ proposal.id }}</span><strong>{{ proposal.title }}</strong><small>{{ proposal.investigator }}</small></div></td>
              <td><span class="institution-code">{{ shortCmi(proposal.cmi) }}</span><small class="table-subtext">{{ proposal.cmi }}</small></td>
              <td><div class="objective-cell"><span>{{ objectiveCode(proposal.objective) }}</span><small>{{ objectiveName(proposal.objective) }}</small></div></td>
              <td><span class="status-badge" :class="statusTone(proposal.status)">{{ proposal.status }}</span></td>
              <td><span class="ethics-badge" :class="ethicsTone(proposal.ethics)">{{ proposal.ethics }}</span></td>
              <td><span class="committee-code">{{ proposal.committee }}</span></td>
              <td><button class="row-open" aria-label="Open proposal"><ArrowUpRight :size="17" /></button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="visible.length" class="proposal-mobile-list">
        <button v-for="proposal in visible" :key="proposal.id" class="proposal-mobile-card" @click="emit('select', proposal)">
          <div class="mobile-card-top"><span class="mono-id">{{ proposal.id }}</span><span class="status-badge" :class="statusTone(proposal.status)">{{ proposal.status }}</span></div>
          <strong>{{ proposal.title }}</strong>
          <p>{{ proposal.investigator }} · {{ shortCmi(proposal.cmi) }}</p>
          <div class="mobile-card-bottom"><span class="objective-pill">{{ objectiveCode(proposal.objective) }}</span><span class="ethics-badge" :class="ethicsTone(proposal.ethics)">{{ proposal.ethics }}</span><ArrowUpRight :size="17" /></div>
        </button>
      </div>

      <div v-if="!visible.length" class="empty-state"><span><FileSearch :size="28" /></span><h2>No proposals found</h2><p>Try a broader search or clear the filters to see the full portfolio.</p><button class="button button-secondary" @click="emit('reset')"><FilterX :size="16" /> Clear all filters</button></div>

      <footer class="table-footer">
        <div class="table-meta"><span v-if="filtered.length">Showing {{ startRow }}–{{ endRow }} of {{ filtered.length }}</span><span v-else>No matching records</span><label class="sort-control"><ArrowUpDown :size="14" /><select v-model="sort" aria-label="Sort proposals"><option value="id-asc">ID: ascending</option><option value="id-desc">ID: descending</option><option value="title">Project title</option><option value="status">Project status</option><option value="cmi">Institution</option></select></label></div>
        <nav v-if="totalPages > 1" class="pagination" aria-label="Proposal pages"><button :disabled="page === 1" aria-label="Previous page" @click="page--"><ArrowLeft :size="16" /></button><button v-for="number in pageNumbers" :key="number" :class="{ active: page === number }" @click="page = number">{{ number }}</button><button :disabled="page === totalPages" aria-label="Next page" @click="page++"><ArrowRight :size="16" /></button></nav>
      </footer>
    </section>
  </div>
</template>
