<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Activity, BookOpenCheck, ChevronDown, ClipboardCheck, FilePlus2, Files, FlaskConical, LayoutDashboard, LogOut, Menu, Network, Plus, RefreshCw, Settings, ShieldCheck, Target, UserRound, Users, WalletCards, X } from 'lucide-vue-next'
import BrandMark from '../components/BrandMark.vue'
import GoogleSignInButton from '../components/GoogleSignInButton.vue'
import OverviewPage from '../portal/OverviewPage.vue'
import ProposalsPage from '../portal/ProposalsPage.vue'
import BudgetPage from '../portal/BudgetPage.vue'
import ResearchersPage from '../portal/ResearchersPage.vue'
import CompliancePage from '../portal/CompliancePage.vue'
import StrategyPage from '../portal/StrategyPage.vue'
import UsersPage from '../portal/UsersPage.vue'
import ActivityPage from '../portal/ActivityPage.vue'
import ProfilePage from '../portal/ProfilePage.vue'
import { api } from '../lib/api.js'
import { googleAuth, googleSignIn, googleSignOut } from '../lib/googleAuth.js'
import { session, signOut } from '../lib/session.js'
import { notify } from '../lib/toast.js'

const route = useRoute()
const router = useRouter()
const mobileOpen = ref(false)
const accountOpen = ref(false)
const section = computed(() => route.params.section || 'overview')
const isAdmin = computed(() => session.user?.role === 'admin')
const initials = computed(() => session.user?.name?.split(' ').filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'U')
const pages = { overview: OverviewPage, proposals: ProposalsPage, budgets: BudgetPage, researchers: ResearchersPage, compliance: CompliancePage, strategy: StrategyPage, users: UsersPage, activity: ActivityPage, profile: ProfilePage }
const labels = { overview: 'Overview', proposals: isAdmin.value ? 'Proposal management' : 'My research proposals', researchers: 'Researcher directory', compliance: 'Compliance monitoring', strategy: 'Strategic plan', users: 'User management', activity: 'Activity log', profile: 'Account & profile' }
const pageTitle = computed(() => ({ overview: 'Overview', proposals: isAdmin.value ? 'Proposal management' : 'My research proposals', budgets: 'Budget & milestones', researchers: 'Researcher directory', compliance: 'Compliance monitoring', strategy: 'Strategic plan', users: 'User management', activity: 'Activity log', profile: 'Account & profile' })[section.value] || 'Overview')
const currentPage = computed(() => pages[section.value] || OverviewPage)
const adminNav = [
  { section: 'overview', label: 'Overview', icon: LayoutDashboard },
  { section: 'proposals', label: 'Proposals', icon: Files },
  { section: 'budgets', label: 'Budget & milestones', icon: WalletCards },
  { section: 'researchers', label: 'Researchers', icon: Users },
  { section: 'compliance', label: 'Compliance', icon: ClipboardCheck },
  { section: 'strategy', label: 'Strategic plan', icon: Target },
  { section: 'users', label: 'User management', icon: ShieldCheck },
  { section: 'activity', label: 'Activity log', icon: Activity },
]
const researcherNav = [
  { section: 'overview', label: 'Overview', icon: LayoutDashboard },
  { section: 'proposals', label: 'My proposals', icon: Files },
  { section: 'profile', label: 'My researcher profile', icon: UserRound },
]
const navigation = computed(() => isAdmin.value ? adminNav : researcherNav)

watch(section, value => {
  mobileOpen.value = false
  accountOpen.value = false
  if (!pages[value] || (!isAdmin.value && !['overview', 'proposals', 'profile'].includes(value))) router.replace('/portal/overview')
}, { immediate: true })

function onUnauthorized() {
  if (!session.user) return
  session.user = null
  session.checked = true
  notify('Your session has expired. Sign in again to return to your workspace.', 'info')
  router.replace({ name: 'login', query: { redirect: route.fullPath } })
}
onMounted(() => window.addEventListener('cmi:unauthorized', onUnauthorized))
onBeforeUnmount(() => window.removeEventListener('cmi:unauthorized', onUnauthorized))

const syncingSheets = ref(false)
const syncVersion = ref(0)
const serverAutoSync = computed(() => ['service-account', 'apps-script'].includes(session.sheetWrite?.mode))
const sheetStatusLabel = computed(() => {
  if (session.sheetWrite?.mode === 'service-account') return 'Auto-sync active (Service Account)'
  if (session.sheetWrite?.mode === 'apps-script') return 'Auto-sync active (Apps Script)'
  if (googleAuth.connected) return `Write sync: ${googleAuth.email}`
  return 'Read-only · Sign in to write'
})

async function logout() {
  await signOut()
  router.push('/')
}
function go(sectionName) { router.push(`/portal/${sectionName}`) }

async function connectGoogleSheets() {
  try {
    await googleSignIn()
    notify(`Google Sheets write access connected (${googleAuth.email}).`)
  } catch (err) {
    notify(err?.message || 'Unable to connect Google Sheets.', 'error')
  }
}

async function disconnectGoogleSheets() {
  await googleSignOut()
  notify('Disconnected Google Sheets write access.', 'info')
}

async function refreshFromSheets() {
  if (!isAdmin.value || syncingSheets.value) return
  syncingSheets.value = true
  try {
    const res = await api('/admin/sync-sheets', { method: 'POST' })
    notify(`Synced ${res.counts?.proposals ?? 0} proposals and ${res.counts?.users ?? 0} accounts from Google Sheets.`)
    syncVersion.value += 1
  } catch (err) {
    notify(err?.message || 'Unable to sync from Google Sheets.', 'error')
  } finally {
    syncingSheets.value = false
  }
}
</script>

<template>
  <div class="portal-layout">
    <button v-if="mobileOpen" class="portal-overlay" aria-label="Close navigation" @click="mobileOpen = false"></button>
    <aside class="portal-sidebar" :class="{ open: mobileOpen }">
      <div class="sidebar-brand"><RouterLink to="/"><BrandMark light /></RouterLink><button aria-label="Close navigation" @click="mobileOpen = false"><X /></button></div>
      <div class="workspace-label"><span>{{ isAdmin ? 'ADMINISTRATION' : 'RESEARCHER WORKSPACE' }}</span><strong>{{ isAdmin ? 'CMI Operations' : 'My Research Hub' }}</strong></div>
      <nav class="portal-nav" aria-label="Portal navigation">
        <span class="nav-section-label">WORKSPACE</span>
        <RouterLink v-for="item in navigation" :key="item.section" :to="`/portal/${item.section}`" :class="{ active: section === item.section }"><component :is="item.icon" :size="19" /><span>{{ item.label }}</span><i v-if="section === item.section"></i></RouterLink>
        <template v-if="isAdmin"><span class="nav-section-label secondary-label">ACCOUNT</span><RouterLink to="/portal/profile" :class="{ active: section === 'profile' }"><Settings :size="19" /><span>Account settings</span><i v-if="section === 'profile'"></i></RouterLink></template>
      </nav>
      <div v-if="!isAdmin" class="sidebar-submit"><FilePlus2 :size="23" /><strong>Have a new research idea?</strong><p>Prepare a draft or submit it for consortium review.</p><RouterLink to="/portal/proposals?new=1">New proposal <Plus :size="15" /></RouterLink></div>
      <div class="sidebar-source" style="flex-direction: column; align-items: stretch; gap: 8px;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <Network :size="18" />
          <div>
            <strong>Google Sheets (8 tabs)</strong>
            <span>{{ sheetStatusLabel }}</span>
          </div>
        </div>
        <template v-if="serverAutoSync">
          <button v-if="isAdmin" type="button" class="button button-secondary button-small" style="width: 100%;" :disabled="syncingSheets" @click="refreshFromSheets"><RefreshCw :size="13" /> {{ syncingSheets ? 'Syncing…' : 'Sync now' }}</button>
        </template>
        <GoogleSignInButton v-else-if="!googleAuth.connected" :label="googleAuth.loading ? 'Connecting…' : 'Sign in with Google'" :disabled="googleAuth.loading" @click="connectGoogleSheets" />
        <div v-else style="display: flex; gap: 6px;">
          <button v-if="isAdmin" type="button" class="button button-secondary button-small" style="flex: 1;" :disabled="syncingSheets" @click="refreshFromSheets"><RefreshCw :size="13" /> {{ syncingSheets ? 'Syncing…' : 'Sync' }}</button>
          <button type="button" class="button button-secondary button-small" style="flex: 1;" @click="disconnectGoogleSheets">Disconnect</button>
        </div>
      </div>
      <div class="sidebar-account"><span class="account-avatar">{{ initials }}</span><div><strong>{{ session.user?.name }}</strong><small>{{ isAdmin ? 'System administrator' : 'Researcher account' }}</small></div><button aria-label="Sign out" title="Sign out" @click="logout"><LogOut :size="17" /></button></div>
    </aside>

    <div class="portal-main-wrap">
      <header class="portal-topbar">
        <div class="topbar-title"><button class="mobile-sidebar-button" aria-label="Open navigation" @click="mobileOpen = true"><Menu /></button><div><span>CMI Research Portal <i>/</i> {{ pageTitle }}</span><h1>{{ pageTitle }}</h1></div></div>
        <div class="topbar-actions"><span class="system-status"><i></i> System online</span><RouterLink v-if="section !== 'proposals'" class="button button-primary button-small" to="/portal/proposals?new=1"><Plus :size="16" />{{ isAdmin ? 'Add proposal' : 'New proposal' }}</RouterLink><div class="account-menu-wrap"><button class="topbar-account" @click="accountOpen = !accountOpen"><span class="account-avatar">{{ initials }}</span><div><strong>{{ session.user?.name }}</strong><small>{{ isAdmin ? 'Administrator' : 'Researcher' }}</small></div><ChevronDown :size="15" /></button><div v-if="accountOpen" class="account-dropdown"><div><strong>{{ session.user?.name }}</strong><span>{{ session.user?.email }}</span></div><RouterLink to="/portal/profile"><UserRound :size="16" /> Account & profile</RouterLink><RouterLink to="/"><BookOpenCheck :size="16" /> View public website</RouterLink><button @click="logout"><LogOut :size="16" /> Sign out</button></div></div></div>
      </header>
      <main class="portal-content"><component :is="currentPage" :key="`${section}-${syncVersion}`" @navigate="go" /></main>
      <footer class="portal-footer"><span>MinSU CMI Research Portal</span><span>Secure · Persistent · Role-based</span></footer>
    </div>
  </div>
</template>
