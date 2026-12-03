<script setup>
import { computed } from 'vue'
import { ArrowRight, ArrowUpRight, CheckCircle2, CircleAlert, Clock3, FileText, Landmark, Network, ShieldCheck, Target, UsersRound } from 'lucide-vue-next'
import StatusDonut from '../components/StatusDonut.vue'
import { committees, objectives } from '../data/portfolio'
import { countBy, formatPeso, objectiveCode, objectiveName, shortCmi } from '../utils/format'

const props = defineProps({ proposals: Array, researchers: Array })
const emit = defineEmits(['navigate', 'objective', 'committee', 'select', 'review', 'source'])

const stats = computed(() => ({
  total: props.proposals.length,
  ongoing: props.proposals.filter(p => p.status === 'Ongoing').length,
  completed: props.proposals.filter(p => p.status === 'Completed').length,
  proposed: props.proposals.filter(p => p.status === 'Proposed').length,
  cleared: props.proposals.filter(p => p.ethics === 'Cleared').length,
  exempted: props.proposals.filter(p => p.ethics === 'Exempted').length,
  review: props.proposals.filter(p => p.ethics === 'In Review').length,
}))
const clearedRate = computed(() => stats.value.total ? (stats.value.cleared / stats.value.total) * 100 : 0)
const benchmark = computed(() => objectives.reduce((sum, item) => sum + item.benchmark, 0))
const objectiveStats = computed(() => objectives.map(item => {
  const fullName = `${item.code}: ${item.name}`
  return { ...item, fullName, count: props.proposals.filter(p => p.objective === fullName).length }
}))
const maxObjective = computed(() => Math.max(...objectiveStats.value.map(item => item.count), 1))
const committeeStats = computed(() => {
  const counts = countBy(props.proposals, 'committee')
  return committees.map(item => ({ ...item, count: counts[item.code] || 0 }))
})
const reviewQueue = computed(() => props.proposals.filter(p => p.ethics === 'In Review'))
const institutionStats = computed(() => Object.entries(countBy(props.proposals, 'cmi')).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5))
const institutionCount = computed(() => new Set(props.proposals.map(item => item.cmi).filter(Boolean)).size)
const maxInstitution = computed(() => institutionStats.value[0]?.count || 1)
</script>

<template>
  <div class="view overview-view">
    <section class="overview-hero">
      <div class="hero-copy">
        <p class="eyebrow"><span class="eyebrow-line" /> MHRDC operational plan · CY 2026–2027</p>
        <h1>Research alignment,<br><em>made visible.</em></h1>
        <p class="hero-description">A clear view of the CMI master portfolio—connecting every proposal to the people, priorities, and committees moving MIMAROPA research forward.</p>
        <div class="hero-actions">
          <button class="button button-primary" @click="emit('navigate', 'proposals')">Explore proposals <ArrowRight :size="17" /></button>
          <button class="button button-quiet" @click="emit('source')">View data source <ArrowUpRight :size="16" /></button>
        </div>
      </div>
      <div class="hero-index" aria-label="Portfolio structure">
        <div class="index-map" aria-hidden="true">
          <svg viewBox="0 0 320 200" fill="none"><path d="M-20 152C41 120 42 50 116 52C190 54 185 124 250 103C296 88 300 43 344 29"/><path d="M-30 181C34 149 64 84 121 88C180 92 192 150 258 132C302 120 317 80 347 68"/><path d="M-12 116C39 89 48 18 111 20C181 23 189 91 245 71C287 56 298 15 334 3"/></svg>
          <span class="map-node node-one"/><span class="map-node node-two"/><span class="map-node node-three"/><span class="map-node node-four"/>
        </div>
        <div class="index-content">
          <span class="index-label">Portfolio architecture</span>
          <div class="index-numbers"><div><strong>09</strong><span>strategic<br>objectives</span></div><div><strong>05</strong><span>lead<br>committees</span></div></div>
          <div class="index-foot"><Network :size="16" /> One connected regional portfolio</div>
        </div>
      </div>
    </section>

    <section class="metric-strip" aria-label="Portfolio key metrics">
      <article class="metric-item metric-featured">
        <div class="metric-icon"><FileText :size="20" /></div>
        <div><span>Linked proposals</span><strong>{{ stats.total }}</strong><small>Across {{ institutionCount }} lead institutions</small></div>
      </article>
      <article class="metric-item">
        <div class="metric-top"><span>Active research</span><Clock3 :size="18" /></div>
        <strong>{{ stats.ongoing }}</strong>
        <small>{{ stats.completed }} completed · {{ stats.proposed }} proposed</small>
      </article>
      <article class="metric-item">
        <div class="metric-top"><span>Ethics cleared</span><ShieldCheck :size="18" /></div>
        <strong>{{ clearedRate.toFixed(1) }}<sup>%</sup></strong>
        <small>{{ stats.cleared }} cleared · {{ stats.exempted }} exempted</small>
      </article>
      <article class="metric-item">
        <div class="metric-top"><span>Plan benchmark</span><Landmark :size="18" /></div>
        <strong class="money-value">{{ formatPeso(benchmark) }}</strong>
        <small>Consortium allocation—not disbursement</small>
      </article>
    </section>

    <section class="dashboard-grid">
      <article class="panel alignment-panel">
        <header class="panel-header">
          <div><p class="section-kicker">MHRDC alignment</p><h2>Proposals by strategic objective</h2></div>
          <button class="text-link" @click="emit('navigate', 'strategy')">View plan <ArrowUpRight :size="15" /></button>
        </header>
        <div class="alignment-chart">
          <button v-for="item in objectiveStats" :key="item.code" class="alignment-row" @click="emit('objective', item.fullName)">
            <span class="alignment-code">{{ item.code }}</span>
            <span class="alignment-name">{{ item.name }}</span>
            <span class="bar-track"><span class="bar-fill" :style="{ width: `${Math.max((item.count / maxObjective) * 100, item.count ? 5 : 0)}%` }" /></span>
            <strong>{{ String(item.count).padStart(2, '0') }}</strong>
            <ArrowUpRight class="row-arrow" :size="15" />
          </button>
        </div>
        <footer class="panel-footnote"><Target :size="14" /> Select an objective to open its linked proposals.</footer>
      </article>

      <article class="panel status-panel">
        <header class="panel-header"><div><p class="section-kicker">Portfolio pulse</p><h2>Project status</h2></div></header>
        <StatusDonut :proposals="proposals" />
        <div class="completion-callout"><CheckCircle2 :size="19" /><div><strong>{{ stats.total ? Math.round((stats.completed / stats.total) * 100) : 0 }}% completed</strong><span>{{ stats.ongoing }} projects currently in progress</span></div></div>
        <div class="ethics-mini">
          <div><span>Researcher directory</span><strong>{{ researchers.length }} profiles</strong></div>
          <button class="round-arrow" aria-label="View researchers" @click="emit('navigate', 'researchers')"><UsersRound :size="18" /></button>
        </div>
      </article>
    </section>

    <section class="lower-grid">
      <article class="panel attention-panel">
        <header class="panel-header">
          <div><p class="section-kicker">Action queue</p><h2>Ethics reviews in progress</h2></div>
          <span class="count-chip"><CircleAlert :size="14" /> {{ reviewQueue.length }}</span>
        </header>
        <div class="attention-list">
          <button v-for="proposal in reviewQueue" :key="proposal.id" @click="emit('select', proposal)">
            <span class="attention-marker" />
            <span class="attention-copy"><strong>{{ proposal.title }}</strong><small>{{ proposal.investigator }} · {{ shortCmi(proposal.cmi) }}</small></span>
            <span class="soft-badge">{{ objectiveCode(proposal.objective) }}</span>
            <ArrowUpRight :size="17" />
          </button>
        </div>
        <button class="panel-bottom-link" @click="emit('review')">Open review queue <ArrowRight :size="15" /></button>
      </article>

      <article class="panel committee-panel">
        <header class="panel-header"><div><p class="section-kicker">Ownership</p><h2>Lead committees</h2></div></header>
        <div class="committee-list">
          <button v-for="item in committeeStats" :key="item.code" @click="emit('committee', item.code)">
            <div><strong>{{ item.code }}</strong><span>{{ item.count }} linked</span></div>
            <span class="committee-track"><span :style="{ width: `${(item.count / stats.total) * 100}%` }" /></span>
          </button>
        </div>
      </article>
    </section>

    <section class="institution-band">
      <div class="institution-intro"><p class="section-kicker">Collaboration footprint</p><h2>Where the research lives</h2><p>Top lead institutions by linked proposal count.</p></div>
      <div class="institution-bars">
        <div v-for="item in institutionStats" :key="item.name" class="institution-item">
          <div><strong>{{ shortCmi(item.name) }}</strong><span>{{ item.count }}</span></div>
          <span class="institution-track"><span :style="{ width: `${(item.count / maxInstitution) * 100}%` }" /></span>
          <small>{{ item.name }}</small>
        </div>
      </div>
    </section>

    <div class="data-disclaimer"><CircleAlert :size="16" /><p><strong>A note on financials:</strong> Approved, obligated, and disbursed budget cells are blank in the source. This dashboard never treats missing actuals as spending. Amounts labeled “benchmark” come from the MHRDC operational plan.</p></div>
  </div>
</template>
