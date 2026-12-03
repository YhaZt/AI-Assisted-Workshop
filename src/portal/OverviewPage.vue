<script setup>
import { computed, onMounted, ref } from 'vue'
import { Activity, AlertTriangle, ArrowRight, Building2, CheckCircle2, ClipboardCheck, Clock3, FilePlus2, Files, FlaskConical, Target, TrendingUp, Users, WalletCards } from 'lucide-vue-next'
import StatusBadge from '../components/StatusBadge.vue'
import { api, formatDate, formatDateTime, formatMoney } from '../lib/api.js'
import { session } from '../lib/session.js'

const emit = defineEmits(['navigate'])
const isAdmin = computed(() => session.user?.role === 'admin')
const loading = ref(true)
const error = ref('')
const data = ref(null)
const firstName = computed(() => session.user?.name?.replace(/^Dr\.\s*/, '').split(' ')[0] || 'Researcher')
const statusCount = status => data.value?.statusCounts?.find(item => item.status === status)?.count || 0
const maxAlignment = computed(() => Math.max(1, ...(data.value?.alignment || []).map(item => item.current)))
const statusPercent = status => Math.round(statusCount(status) / Math.max(1, data.value?.totals?.proposals || 0) * 100)
const workbookKpis = computed(() => data.value?.workbook?.kpis || {})
const committeeAnalytics = computed(() => data.value?.workbook?.committees || [])
const maxCommitteeBudget = computed(() => Math.max(1, ...committeeAnalytics.value.flatMap(item => [Number(item.approved_budget || 0), Number(item.disbursed_budget || 0)])))
const formatPercent = value => `${(Number(value || 0) * 100).toFixed(1)}%`
const ownCounts = computed(() => {
  const proposals = data.value?.proposals || []
  return { total: proposals.length, review: proposals.filter(p => p.status === 'Proposed').length, ongoing: proposals.filter(p => p.status === 'Ongoing').length, completed: proposals.filter(p => p.status === 'Completed').length }
})
const greeting = computed(() => {
  const hour = Number(new Intl.DateTimeFormat('en-PH', { hour: '2-digit', hour12: false, timeZone: 'Asia/Manila' }).format(new Date()))
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
})

async function load() {
  loading.value = true; error.value = ''
  try { data.value = await api(isAdmin.value ? '/admin/overview' : '/me/overview') } catch (requestError) { error.value = requestError.message } finally { loading.value = false }
}
onMounted(load)
</script>

<template>
  <div v-if="loading" class="page-loading"><span class="spinner dark"></span><p>Loading your research workspace…</p></div>
  <div v-else-if="error" class="page-error"><ClipboardCheck :size="35" /><h2>Unable to load the dashboard</h2><p>{{ error }}</p><button class="button button-primary" @click="load">Try again</button></div>
  <div v-else class="dashboard-page">
    <section class="welcome-banner">
      <div><span class="eyebrow">{{ isAdmin ? 'REGIONAL RESEARCH INDEX / 2026–27' : 'MY RESEARCH FIELD NOTES' }}</span><h2>{{ isAdmin ? 'Regional research, at a glance.' : 'Your research, in motion.' }}</h2><p>{{ greeting }}, {{ firstName }}. {{ isAdmin ? 'Review the current picture of proposals, people, and strategic activity across the consortium.' : 'Keep your proposals moving and stay connected to the consortium’s research agenda.' }}</p></div>
      <div class="welcome-actions"><RouterLink v-if="!isAdmin" class="button button-lime" to="/portal/proposals?new=1"><FilePlus2 :size="17" /> Submit new proposal</RouterLink><RouterLink v-else class="button button-lime" to="/portal/proposals?status=Proposed"><Clock3 :size="17" /> Review pending proposals</RouterLink><span><i></i> Database connected</span></div>
    </section>

    <template v-if="isAdmin">
      <section class="metric-grid">
        <article><div class="metric-icon green"><Files /></div><div class="metric-heading"><span>Total proposals</span><TrendingUp :size="16" /></div><strong>{{ data.totals.proposals }}</strong><p>Across {{ data.totals.institutions }} participating institutions</p></article>
        <article><div class="metric-icon amber"><Clock3 /></div><div class="metric-heading"><span>Awaiting review</span><RouterLink to="/portal/proposals?status=Proposed"><ArrowRight :size="16" /></RouterLink></div><strong>{{ data.totals.awaiting_review }}</strong><p>Proposed submissions requiring attention</p></article>
        <article><div class="metric-icon blue"><FlaskConical /></div><div class="metric-heading"><span>Active research</span><span class="metric-rate">{{ Math.round(data.totals.ongoing / Math.max(1, data.totals.proposals) * 100) }}%</span></div><strong>{{ data.totals.ongoing }}</strong><p>{{ data.totals.completed }} completed projects in the portfolio</p></article>
        <article><div class="metric-icon violet"><Users /></div><div class="metric-heading"><span>Research network</span><RouterLink to="/portal/researchers"><ArrowRight :size="16" /></RouterLink></div><strong>{{ data.researchers }}</strong><p>{{ data.users.researchers }} registered researcher accounts</p></article>
      </section>

      <section class="dashboard-main-grid">
        <article class="panel alignment-panel"><header class="panel-heading"><div><span class="eyebrow">OPERATIONAL PLAN</span><h3>Strategic objective alignment</h3></div><RouterLink to="/portal/strategy">View plan <ArrowRight :size="15" /></RouterLink></header><div class="alignment-list"><div v-for="item in data.alignment" :key="item.code"><span class="alignment-code">{{ item.code }}</span><div><p>{{ item.name }}<span>{{ item.current }} / {{ item.planned || '—' }} planned</span></p><div class="progress-track"><i :style="{ width: `${Math.max(3, item.current / maxAlignment * 100)}%` }"></i></div></div></div></div></article>
        <article class="panel status-panel"><header class="panel-heading"><div><span class="eyebrow">PORTFOLIO HEALTH</span><h3>Proposal status</h3></div></header><div class="atlas-status-summary"><div class="atlas-status-total"><span>ALL PORTFOLIO STAGES</span><strong>{{ data.totals.proposals }}</strong><small>proposal records</small></div><div class="atlas-stacked-bar" aria-label="Proposal status distribution"><i class="completed" :style="{ width: `${statusPercent('Completed')}%` }"></i><i class="ongoing" :style="{ width: `${statusPercent('Ongoing')}%` }"></i><i class="proposed" :style="{ width: `${statusPercent('Proposed')}%` }"></i></div><div class="status-legend atlas-dashboard-legend"><div><i class="status-dot completed"></i><span>Completed</span><strong>{{ statusCount('Completed') }}</strong></div><div><i class="status-dot ongoing"></i><span>Ongoing</span><strong>{{ statusCount('Ongoing') }}</strong></div><div><i class="status-dot proposed"></i><span>Proposed</span><strong>{{ statusCount('Proposed') }}</strong></div><div><i class="status-dot other"></i><span>Other</span><strong>{{ data.totals.proposals - statusCount('Completed') - statusCount('Ongoing') - statusCount('Proposed') }}</strong></div></div></div><div class="ethics-note"><CheckCircle2 :size="17" /><span><strong>{{ data.ethicsCounts.find(item => item.ethics === 'Cleared')?.count || 0 }} ethics-cleared</strong> proposals across the portfolio</span></div></article>
      </section>

      <section class="dashboard-main-grid workbook-analytics-grid">
        <article class="panel workbook-kpi-panel"><header class="panel-heading"><div><span class="eyebrow">CALC_MHRDC_ANALYTICS · COMPLETE KPI LEDGER</span><h3>Workbook performance metrics</h3></div><WalletCards :size="20" /></header><div class="workbook-kpi-ledger"><div><span>Total linked proposals</span><strong>{{ workbookKpis.linked_proposals || 0 }}</strong></div><div><span>Total approved budget</span><strong>{{ formatMoney(workbookKpis.approved_budget) }}</strong></div><div><span>Total obligated budget</span><strong>{{ formatMoney(workbookKpis.obligated_budget) }}</strong></div><div><span>Total disbursed budget</span><strong>{{ formatMoney(workbookKpis.disbursed_budget) }}</strong></div><div><span>Overall BUR</span><strong>{{ formatPercent(workbookKpis.overall_bur) }}</strong></div><div><span>High / delayed risk projects</span><strong>{{ workbookKpis.high_delayed_risks || 0 }}</strong></div><div><span>Ethics cleared</span><strong>{{ formatPercent(workbookKpis.ethics_cleared_pct) }}</strong></div><div><span>LGU adopted · KPI / all 100</span><strong>{{ workbookKpis.lgu_policy_adopted_count || 0 }} / {{ workbookKpis.lgu_policy_adopted_all_count || 0 }}</strong></div></div></article>
        <article class="panel committee-budget-panel"><header class="panel-heading"><div><span class="eyebrow">APPROVED VS DISBURSED · LEAD COMMITTEE</span><h3>Committee financial utilization</h3></div><RouterLink to="/portal/budgets" aria-label="Open budget and milestones"><ArrowRight :size="16" /></RouterLink></header><div class="committee-budget-chart"><div v-for="item in committeeAnalytics" :key="item.code"><header><strong>{{ item.committee }}</strong><span>{{ formatMoney(item.benchmark) }} allotted</span></header><div class="budget-bar-row"><span>Approved</span><div><i class="approved" :style="{ width: `${item.approved_budget ? Math.max(3, item.approved_budget / maxCommitteeBudget * 100) : 0}%` }"></i></div><strong>{{ formatMoney(item.approved_budget) }}</strong></div><div class="budget-bar-row"><span>Disbursed</span><div><i class="disbursed" :style="{ width: `${item.disbursed_budget ? Math.max(3, item.disbursed_budget / maxCommitteeBudget * 100) : 0}%` }"></i></div><strong>{{ formatMoney(item.disbursed_budget) }}</strong></div><footer><span>BUR {{ formatPercent(item.bur) }}</span><span><AlertTriangle :size="12" /> {{ item.actual_high_risks }} actual · {{ item.high_risks }} benchmark risks</span></footer></div></div><p class="chart-source-note">Bars use raw proposal-to-milestone joins and reconcile to the headline actuals. Allotted amounts are separate plan benchmarks; inconsistent source group cells are disclosed in Budget.</p></article>
      </section>

      <section class="dashboard-secondary-grid">
        <article class="panel recent-panel"><header class="panel-heading"><div><span class="eyebrow">LATEST RECORDS</span><h3>Recently updated proposals</h3></div><RouterLink to="/portal/proposals">All proposals <ArrowRight :size="15" /></RouterLink></header><div class="compact-table-wrap"><table class="compact-table"><thead><tr><th>Proposal</th><th>Institution</th><th>Status</th><th>Updated</th></tr></thead><tbody><tr v-for="item in data.recentProposals" :key="item.id"><td><RouterLink :to="`/portal/proposals?open=${item.id}`"><strong>{{ item.title }}</strong><span>{{ item.id }} · {{ item.investigator }}</span></RouterLink></td><td>{{ item.institution }}</td><td><StatusBadge :value="item.status" /></td><td>{{ formatDate(item.updated_at) }}</td></tr></tbody></table></div></article>
        <article class="panel activity-panel"><header class="panel-heading"><div><span class="eyebrow">AUDIT TRAIL</span><h3>Recent activity</h3></div><RouterLink to="/portal/activity" aria-label="View all activity"><ArrowRight :size="16" /></RouterLink></header><div class="activity-list"><div v-for="item in data.activity" :key="item.id"><span class="activity-symbol"><Activity :size="15" /></span><div><strong>{{ item.action }}</strong><p>{{ item.detail }}</p><small>{{ item.actor_name || 'System' }} · {{ formatDateTime(item.created_at) }}</small></div></div></div></article>
      </section>

      <section class="admin-insight-strip"><div><Target :size="22" /><span>Plan benchmark<strong>{{ formatMoney(data.alignment.reduce((sum, item) => sum + item.benchmark, 0)) }}</strong></span></div><div><Building2 :size="22" /><span>Leading institution<strong>{{ data.institutions[0]?.institution || 'No records' }}</strong></span></div><div><ClipboardCheck :size="22" /><span>Compliance records<strong>{{ data.compliance.total }} tracked</strong></span></div><p>All 49 source projects have populated financial and risk actuals. Operational-plan benchmarks remain separate.</p></section>
    </template>

    <template v-else>
      <section class="metric-grid researcher-metrics"><article><div class="metric-icon green"><Files /></div><span>My proposals</span><strong>{{ ownCounts.total }}</strong><p>All research submissions</p></article><article><div class="metric-icon amber"><Clock3 /></div><span>Awaiting review</span><strong>{{ ownCounts.review }}</strong><p>Submitted for committee attention</p></article><article><div class="metric-icon blue"><FlaskConical /></div><span>Ongoing</span><strong>{{ ownCounts.ongoing }}</strong><p>Currently in implementation</p></article><article><div class="metric-icon violet"><CheckCircle2 /></div><span>Completed</span><strong>{{ ownCounts.completed }}</strong><p>Research delivered</p></article></section>
      <section class="researcher-dashboard-grid">
        <article class="panel my-research-panel"><header class="panel-heading"><div><span class="eyebrow">MY SUBMISSIONS</span><h3>Research progress</h3></div><RouterLink to="/portal/proposals">View all <ArrowRight :size="15" /></RouterLink></header><div v-if="data.proposals.length" class="research-progress-list"><RouterLink v-for="item in data.proposals.slice(0, 5)" :key="item.id" :to="`/portal/proposals?open=${item.id}`"><span class="proposal-file-icon"><Files :size="19" /></span><div><strong>{{ item.title }}</strong><p>{{ item.id }} · {{ item.objective }}</p><div class="proposal-progress-line"><i :class="item.status.toLowerCase()"></i></div></div><StatusBadge :value="item.status" /><ArrowRight :size="16" /></RouterLink></div><div v-else class="empty-inline"><FilePlus2 :size="36" /><h3>Your research workspace is ready</h3><p>Start your first proposal as a draft, then submit it when the details are complete.</p><RouterLink class="button button-primary" to="/portal/proposals?new=1">Create first proposal</RouterLink></div></article>
        <aside class="researcher-side-stack"><article class="panel profile-summary"><span class="profile-large-icon"><FlaskConical :size="27" /></span><span class="eyebrow">RESEARCHER PROFILE</span><h3>{{ session.user.name }}</h3><p>{{ session.user.institution }}</p><dl><div><dt>Researcher ID</dt><dd>{{ data.profile?.id || 'Not linked' }}</dd></div><div><dt>Specialization</dt><dd>{{ data.profile?.specialization || 'Add your research focus' }}</dd></div><div><dt>Account status</dt><dd><span class="active-text">Active</span></dd></div></dl><RouterLink to="/portal/profile">View my profile <ArrowRight :size="15" /></RouterLink></article><article class="next-step-card"><Target :size="25" /><h3>Connect your next idea to the regional plan.</h3><p>Every submission is assigned to a strategic objective and its accountable committee.</p><RouterLink to="/portal/proposals?new=1">Start a proposal <ArrowRight :size="15" /></RouterLink></article></aside>
      </section>
    </template>
  </div>
</template>
