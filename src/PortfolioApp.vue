<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ArrowUpRight, CheckCircle2, Database, FileText, LayoutDashboard, Menu, Search, Sheet, Target, UsersRound, X } from 'lucide-vue-next'
import OverviewView from './views/OverviewView.vue'
import ProposalsView from './views/ProposalsView.vue'
import ResearchersView from './views/ResearchersView.vue'
import StrategyView from './views/StrategyView.vue'
import ProposalDrawer from './components/ProposalDrawer.vue'
import CommandPalette from './components/CommandPalette.vue'
import DataSourceModal from './components/DataSourceModal.vue'
import { researchers, SNAPSHOT_DATE, SOURCE_URL, snapshotProposals } from './data/portfolio'
import { downloadProposals } from './utils/csv'

const views = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, description: 'Portfolio intelligence' },
  { id: 'proposals', label: 'Proposals', icon: FileText, description: 'Research explorer' },
  { id: 'researchers', label: 'Researchers', icon: UsersRound, description: 'Expertise directory' },
  { id: 'strategy', label: 'Strategic plan', icon: Target, description: 'MHRDC alignment' },
]
const validViews = views.map(item => item.id)
const currentView = ref(validViews.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview')
const mobileMenu = ref(false)
const commandOpen = ref(false)
const sourceOpen = ref(false)
const selectedProposal = ref(null)
const toast = ref('')
let toastTimer
const imported = ref(false)
const proposals = ref(snapshotProposals.map(item => ({ ...item })))

try {
  const stored = localStorage.getItem('cmi-proposals-v1')
  if (stored) {
    const parsed = JSON.parse(stored)
    if (Array.isArray(parsed) && parsed.length) {
      proposals.value = parsed
      imported.value = true
    }
  }
} catch { /* Use the verified workbook snapshot when storage is unavailable. */ }

const filters = reactive({ search: '', status: 'All', ethics: 'All', committee: 'All', objective: 'All', cmi: 'All' })
const filteredProposals = computed(() => {
  const q = filters.search.trim().toLowerCase()
  return proposals.value.filter(item => {
    const matchesSearch = !q || [item.id, item.title, item.abstract, item.cmi, item.investigator, item.theme, item.objective, item.committee, item.initiative].join(' ').toLowerCase().includes(q)
    return matchesSearch &&
      (filters.status === 'All' || item.status === filters.status) &&
      (filters.ethics === 'All' || item.ethics === filters.ethics) &&
      (filters.committee === 'All' || item.committee === filters.committee) &&
      (filters.objective === 'All' || item.objective === filters.objective) &&
      (filters.cmi === 'All' || item.cmi === filters.cmi)
  })
})
const currentMeta = computed(() => views.find(item => item.id === currentView.value))
const selectedResearcher = computed(() => researchers.find(person => person.name === selectedProposal.value?.investigator) || null)

function notify(message) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 3600)
}
function navigate(view) {
  if (!validViews.includes(view)) return
  currentView.value = view
  location.hash = view
  mobileMenu.value = false
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
function resetFilters() {
  Object.assign(filters, { search: '', status: 'All', ethics: 'All', committee: 'All', objective: 'All', cmi: 'All' })
}
function filterAndOpen(key, value) {
  resetFilters()
  filters[key] = value
  selectedProposal.value = null
  navigate('proposals')
}
function showReview() { filterAndOpen('ethics', 'In Review') }
function selectProposal(proposal) { commandOpen.value = false; selectedProposal.value = proposal }
function openResearcher(name) { filterAndOpen('search', name) }
function exportFiltered() {
  downloadProposals(filteredProposals.value, `cmi-proposals-${currentView.value === 'proposals' && Object.values(filters).some((value, index) => index === 0 ? value : value !== 'All') ? 'filtered' : 'all'}.csv`)
  notify(`${filteredProposals.value.length} proposal${filteredProposals.value.length === 1 ? '' : 's'} exported to CSV.`)
}
function exportAll() {
  downloadProposals(proposals.value, 'cmi-master-portfolio.csv')
  notify(`${proposals.value.length} proposals exported to CSV.`)
}
function importData(items) {
  proposals.value = items
  imported.value = true
  try { localStorage.setItem('cmi-proposals-v1', JSON.stringify(items)) } catch { /* The in-memory import still works. */ }
  resetFilters()
  sourceOpen.value = false
  notify(`${items.length} proposals imported. Your dashboard is now updated.`)
}
function restoreSnapshot() {
  proposals.value = snapshotProposals.map(item => ({ ...item }))
  imported.value = false
  try { localStorage.removeItem('cmi-proposals-v1') } catch { /* No action needed. */ }
  resetFilters()
  sourceOpen.value = false
  notify('The verified Google Sheets snapshot has been restored.')
}
function onKey(event) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    commandOpen.value = !commandOpen.value
  }
}
function onHash() {
  const view = location.hash.slice(1)
  if (validViews.includes(view)) currentView.value = view
}
watch(currentView, value => { document.title = `${currentMeta.value?.label || 'Portfolio'} — CMI MIMAROPA` })

onMounted(() => { window.addEventListener('keydown', onKey); window.addEventListener('hashchange', onHash) })
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', onHash); clearTimeout(toastTimer) })
</script>

<template>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <div class="app-shell">
    <div v-if="mobileMenu" class="mobile-nav-backdrop" @click="mobileMenu = false" />
    <aside class="sidebar" :class="{ 'mobile-open': mobileMenu }">
      <div class="brand-row">
        <button class="brand" aria-label="CMI Portfolio home" @click="navigate('overview')">
          <span class="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span><strong>CMI<span>·</span></strong><small>Research portfolio</small></span>
        </button>
        <button class="sidebar-close" aria-label="Close navigation" @click="mobileMenu = false"><X :size="20" /></button>
      </div>
      <div class="sidebar-context"><span>MIMAROPA</span><p>Consortium Member<br>Institutions</p></div>
      <nav class="sidebar-nav" aria-label="Main navigation">
        <span class="nav-label">Workspace</span>
        <button v-for="item in views" :key="item.id" :class="{ active: currentView === item.id }" :aria-current="currentView === item.id ? 'page' : undefined" @click="navigate(item.id)">
          <component :is="item.icon" :size="19" :stroke-width="1.8" />
          <span>{{ item.label }}</span>
          <span v-if="item.id === 'proposals'" class="nav-count">{{ proposals.length }}</span>
          <span v-else-if="item.id === 'researchers'" class="nav-count">{{ researchers.length }}</span>
          <i v-else class="nav-active-dot" />
        </button>
      </nav>
      <div class="sidebar-spacer" />
      <button class="sidebar-source" @click="sourceOpen = true">
        <span class="source-icon"><Database :size="18" /></span>
        <span><strong>Google Sheets source</strong><small>{{ imported ? 'Local import active' : `Snapshot · ${SNAPSHOT_DATE}` }}</small></span>
        <ArrowUpRight :size="15" />
      </button>
      <div class="sidebar-footer"><span class="region-mark">M</span><div><strong>MinSU CMI</strong><small>Operational alignment · 2026</small></div></div>
    </aside>

    <div class="main-column">
      <header class="topbar">
        <div class="topbar-left">
          <button class="mobile-menu-button" aria-label="Open navigation" @click="mobileMenu = true"><Menu :size="21" /></button>
          <span class="mobile-brand">CMI<span>·</span></span>
          <div class="breadcrumb"><span>CMI Master Portfolio</span><i>/</i><strong>{{ currentMeta.label }}</strong></div>
        </div>
        <div class="topbar-actions">
          <button class="global-search" @click="commandOpen = true"><Search :size="17" /><span>Search portfolio</span><kbd>⌘ K</kbd></button>
          <span class="snapshot-chip"><span class="live-dot" />{{ imported ? 'Local snapshot' : 'Sheet snapshot' }}</span>
          <a class="top-source-button" href="#workbook"><Sheet :size="17" /><span>Workbook</span></a>
          <button class="top-source-button" @click="sourceOpen = true"><Database :size="17" /><span>Data source</span></button>
        </div>
      </header>

      <main id="main-content">
        <Transition name="view" mode="out-in">
          <div :key="currentView" class="view-transition">
            <OverviewView v-if="currentView === 'overview'" :proposals="proposals" :researchers="researchers" @navigate="navigate" @objective="value => filterAndOpen('objective', value)" @committee="value => filterAndOpen('committee', value)" @select="selectProposal" @review="showReview" @source="sourceOpen = true" />
            <ProposalsView v-else-if="currentView === 'proposals'" :proposals="proposals" :filtered="filteredProposals" :filters="filters" :imported="imported" @select="selectProposal" @reset="resetFilters" @export="exportFiltered" @source="sourceOpen = true" />
            <ResearchersView v-else-if="currentView === 'researchers'" :researchers="researchers" :proposals="proposals" @proposals="openResearcher" />
            <StrategyView v-else :proposals="proposals" @objective="value => filterAndOpen('objective', value)" @committee="value => filterAndOpen('committee', value)" />
          </div>
        </Transition>
      </main>

      <footer class="app-footer"><div><span class="brand-mark mini" aria-hidden="true"><i /><i /><i /><i /></span><strong>CMI Research Alignment</strong><span>·</span><span>MIMAROPA</span></div><a :href="SOURCE_URL" target="_blank" rel="noreferrer">Original workbook <ArrowUpRight :size="13" /></a></footer>
    </div>
  </div>

  <ProposalDrawer v-if="selectedProposal" :proposal="selectedProposal" :researcher="selectedResearcher" @close="selectedProposal = null" @view-researcher="openResearcher" />
  <CommandPalette v-if="commandOpen" :proposals="proposals" :researchers="researchers" @close="commandOpen = false" @proposal="selectProposal" @researcher="person => { commandOpen = false; openResearcher(person.name) }" />
  <DataSourceModal v-if="sourceOpen" :count="proposals.length" :imported="imported" :snapshot-date="SNAPSHOT_DATE" @close="sourceOpen = false" @import="importData" @export="exportAll" @reset="restoreSnapshot" />

  <Transition name="toast"><div v-if="toast" class="toast" role="status"><CheckCircle2 :size="18" /><span>{{ toast }}</span><button aria-label="Dismiss notification" @click="toast = ''">×</button></div></Transition>
</template>
