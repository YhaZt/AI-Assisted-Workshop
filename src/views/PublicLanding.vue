<script setup>
import { computed, onMounted, ref } from 'vue'
import { ArrowRight, ArrowUpRight, BookOpen, Building2, CheckCircle2, ChevronDown, Database, FileCheck2, FlaskConical, Globe2, Menu, Search, ShieldCheck, Sparkles, Target, Users, X } from 'lucide-vue-next'
import BrandMark from '../components/BrandMark.vue'
import StatusBadge from '../components/StatusBadge.vue'
import ModalDialog from '../components/ModalDialog.vue'
import { api } from '../lib/api.js'

const overview = ref(null)
const proposals = ref([])
const institutions = ref([])
const loading = ref(true)
const loadError = ref('')
const search = ref('')
const objective = ref('')
const institution = ref('')
const visibleCount = ref(6)
const selected = ref(null)
const mobileOpen = ref(false)
const showAllObjectives = ref(false)

const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return proposals.value.filter(item => {
    const matchesQuery = !query || [item.id, item.title, item.abstract, item.investigator, item.institution, item.theme].join(' ').toLowerCase().includes(query)
    return matchesQuery && (!objective.value || item.objective === objective.value) && (!institution.value || item.institution === institution.value)
  })
})
const visibleProposals = computed(() => filtered.value.slice(0, visibleCount.value))
const topObjectives = computed(() => [...(overview.value?.alignment || [])].sort((a, b) => b.current - a.current).slice(0, 5))
const maximumAlignment = computed(() => Math.max(1, ...topObjectives.value.map(item => item.current)))
const proposedCount = computed(() => Math.max(0, (overview.value?.proposals || 0) - (overview.value?.ongoing || 0) - (overview.value?.completed || 0)))

async function loadPublic() {
  loading.value = true
  loadError.value = ''
  try {
    const [stats, catalog] = await Promise.all([api('/public/overview'), api('/public/proposals')])
    overview.value = stats
    proposals.value = catalog.proposals
    institutions.value = catalog.institutions
  } catch (error) { loadError.value = error.message } finally { loading.value = false }
}

function scrollTo(id) {
  mobileOpen.value = false
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
function resetFilters() { search.value = ''; objective.value = ''; institution.value = ''; visibleCount.value = 6 }
function code(item) { return item.objective?.split(':')[0] || 'CMI' }
onMounted(loadPublic)
</script>

<template>
  <div class="public-site">
    <header class="public-header">
      <div class="public-container header-inner">
        <RouterLink to="/" aria-label="MinSU CMI home">
          <BrandMark />
        </RouterLink>
        <nav class="public-nav" :class="{ open: mobileOpen }" aria-label="Public navigation">
          <button @click="scrollTo('research')">Research</button>
          <button @click="scrollTo('strategy')">Strategy</button>
          <button @click="scrollTo('how-it-works')">How it works</button>
          <button @click="scrollTo('about')">About CMI</button>
          <div class="mobile-nav-actions">
            <RouterLink to="/login">Sign in</RouterLink>
            <RouterLink class="button button-primary" to="/register">Create account</RouterLink>
          </div>
        </nav>
        <div class="header-actions">
          <RouterLink class="text-link" to="/login">Sign in</RouterLink>
          <RouterLink class="button button-primary button-small" to="/register">Join the portal
            <ArrowUpRight :size="15" />
          </RouterLink>
        </div>
        <button class="public-menu-button" :aria-label="mobileOpen ? 'Close navigation' : 'Open navigation'"
          @click="mobileOpen = !mobileOpen">
          <X v-if="mobileOpen" />
          <Menu v-else />
        </button>
      </div>
    </header>

    <main>
      <section class="hero-section">
        <div class="hero-orb orb-one"></div>
        <div class="hero-orb orb-two"></div>
        <div class="public-container atlas-edition"><span>MIMAROPA RESEARCH, CONNECTED</span><span>FIVE PROVINCES
            · ONE RESEARCH NETWORK</span></div>
        <div class="public-container hero-grid">
          <div class="hero-copy">
            <h1>Turning regional research into <em>public good.</em></h1>
            <p>One collaborative portal for consortium institutions, researchers, and administrators—moving good ideas
              from proposal to measurable community impact.</p>
            <div class="hero-actions">
              <RouterLink class="button button-lime button-large" to="/register">Start your research journey
                <ArrowRight :size="18" />
              </RouterLink><button class="button button-ghost-light button-large" @click="scrollTo('research')">Explore
                the portfolio</button>
            </div>
          </div>

          <div class="hero-visual" aria-label="Current research portfolio summary">
            <div class="pulse-card">
              <div class="pulse-heading">
                <div><span class="mini-label">CURRENT PORTFOLIO</span>
                  <h2>Regional research pulse</h2>
                </div><span class="pulse-icon">
                  <Globe2 :size="22" />
                </span>
              </div>
              <div class="pulse-main atlas-pulse-main">
                <div class="atlas-index-total"><span>RESEARCH INDEX</span><strong>{{ overview?.proposals ?? '—'
                    }}</strong><small>proposals mapped across the consortium</small></div>
                <div class="pulse-legend atlas-status-ledger">
                  <div><i class="legend-completed"></i><span>Completed</span><strong>{{ overview?.completed ?? '—'
                      }}</strong></div>
                  <div><i class="legend-ongoing"></i><span>Ongoing</span><strong>{{ overview?.ongoing ?? '—' }}</strong>
                  </div>
                  <div><i class="legend-proposed"></i><span>Other stages</span><strong>{{ overview ? proposedCount : '—'
                      }}</strong></div>
                </div>
              </div>
              <div class="pulse-divider"></div>
              <div class="pulse-alignment">
                <div class="mini-label">TOP STRATEGIC ALIGNMENTS</div>
                <div v-for="item in topObjectives.slice(0, 3)" :key="item.code" class="pulse-bar-row"><span>{{ item.code
                    }}</span>
                  <div><i :style="{ width: `${Math.max(8, item.current / maximumAlignment * 100)}%` }"></i></div>
                  <strong>{{ item.current }}</strong>
                </div>
              </div>
            </div>
            <div class="floating-stat"><span>
                <Building2 :size="19" />
              </span>
              <div><strong>{{ overview?.institutions ?? '—' }} institutions</strong><small>One shared research
                  agenda</small></div>
            </div>
            <svg class="hero-network" viewBox="0 0 520 480" aria-hidden="true">
              <path d="M58 354C131 276 138 117 280 99s141 112 216 44M45 161c98 34 137 191 260 219s132-74 190-136" />
              <circle cx="58" cy="354" r="4" />
              <circle cx="280" cy="99" r="4" />
              <circle cx="496" cy="143" r="4" />
              <circle cx="45" cy="161" r="4" />
              <circle cx="305" cy="380" r="4" />
              <circle cx="495" cy="244" r="4" />
            </svg>
          </div>
        </div>
        <div class="public-container hero-metrics">
          <div><strong>{{ overview?.proposals ?? '—' }}</strong><span>Research proposals</span></div>
          <div><strong>{{ overview?.researchers ?? '—' }}</strong><span>Researcher profiles</span></div>
          <div><strong>{{ overview?.objectives ?? '—' }}</strong><span>Strategic objectives</span></div>
          <div><strong>5</strong><span>Lead committees</span></div>
        </div>
      </section>

      <section class="trust-strip">
        <div class="public-container"><span>ONE CONSORTIUM</span><i></i><span>SHARED
            STANDARDS</span><i></i><span>VISIBLE OUTCOMES</span><i></i><span>STRONGER COMMUNITIES</span></div>
      </section>

      <section id="how-it-works" class="section public-container workflow-section">
        <div class="section-heading split-heading">
          <div><span class="eyebrow">FROM IDEA TO IMPACT</span>
            <h2>A clearer path for every<br><em>research milestone.</em></h2>
          </div>
          <p>The portal replaces scattered files and status chasing with a shared, accountable workflow for researchers
            and consortium administrators.</p>
        </div>
        <div class="workflow-grid">
          <article>
            <div class="workflow-number">01</div><span class="feature-icon mint">
              <FileCheck2 />
            </span>
            <h3>Submit with confidence</h3>
            <p>Create a researcher account, prepare your proposal, and submit it against a defined MHRDC strategic
              objective.</p>
            <RouterLink to="/register">Create researcher account
              <ArrowRight :size="15" />
            </RouterLink>
          </article>
          <article>
            <div class="workflow-number">02</div><span class="feature-icon sand">
              <Users />
            </span>
            <h3>Coordinate the review</h3>
            <p>Route proposals to the right committee while administrators monitor ethics, ownership, budgets, and
              review notes.</p>
            <RouterLink to="/login">Administrator sign in
              <ArrowRight :size="15" />
            </RouterLink>
          </article>
          <article>
            <div class="workflow-number">03</div><span class="feature-icon blue">
              <Target />
            </span>
            <h3>See the regional picture</h3>
            <p>Track implementation, compliance, institutional participation, and strategic alignment from one
              operational dashboard.</p><button @click="scrollTo('strategy')">View strategic alignment
              <ArrowRight :size="15" />
            </button>
          </article>
        </div>
      </section>

      <section id="research" class="section research-section">
        <div class="public-container">
          <div class="section-heading split-heading">
            <div><span class="eyebrow">OPEN RESEARCH EXPLORER</span>
              <h2>Discover work happening<br><em>across the region.</em></h2>
            </div>
            <p>Browse the consortium’s current portfolio. Public records show research information without exposing
              private account or contact details.</p>
          </div>
          <div class="research-toolbar">
            <label class="search-field"><input v-model="search" type="search"
                placeholder="Search title, researcher, institution…" aria-label="Search public research"
                @input="visibleCount = 6" /><button v-if="search" aria-label="Clear search" @click="search = ''">
                <X :size="16" />
              </button></label>
            <label><span class="sr-only">Strategic objective</span><select v-model="objective"
                @change="visibleCount = 6">
                <option value="">All strategic objectives</option>
                <option v-for="item in overview?.alignment || []" :key="item.code"
                  :value="`${item.code}: ${item.name}`">{{ item.code }} · {{ item.name }}</option>
              </select>
              <ChevronDown :size="16" />
            </label>
            <label><span class="sr-only">Institution</span><select v-model="institution" @change="visibleCount = 6">
                <option value="">All institutions</option>
                <option v-for="item in institutions" :key="item">{{ item }}</option>
              </select>
              <ChevronDown :size="16" />
            </label>
          </div>
          <div class="results-caption"><span><strong>{{ filtered.length }}</strong> research records</span><button
              v-if="search || objective || institution" @click="resetFilters">Clear all filters
              <X :size="14" />
            </button></div>
          <div v-if="loading" class="public-card-grid">
            <div v-for="n in 6" :key="n" class="research-card skeleton-card"></div>
          </div>
          <div v-else-if="loadError" class="public-empty">
            <Database :size="34" />
            <h3>Research records are temporarily unavailable</h3>
            <p>{{ loadError }}</p><button class="button button-primary" @click="loadPublic">Try again</button>
          </div>
          <div v-else-if="visibleProposals.length" class="public-card-grid">
            <article v-for="item in visibleProposals" :key="item.id" class="research-card" tabindex="0"
              @click="selected = item" @keydown.enter="selected = item">
              <div class="research-card-top"><span class="objective-chip">{{ code(item) }}</span>
                <StatusBadge :value="item.status" />
                <ArrowUpRight class="card-arrow" :size="19" />
              </div>
              <h3>{{ item.title }}</h3>
              <p class="research-abstract">{{ item.abstract }}</p>
              <div class="research-meta"><span>
                  <Building2 :size="15" />{{ item.institution }}
                </span><span>
                  <FlaskConical :size="15" />{{ item.investigator }}
                </span></div>
              <div class="research-card-footer"><span>{{ item.theme || 'Regional research' }}</span><strong>View
                  research
                  <ArrowRight :size="14" />
                </strong></div>
            </article>
          </div>
          <div v-else class="public-empty">
            <Search :size="34" />
            <h3>No research matches those filters</h3>
            <p>Try a broader search or clear the selected filters.</p><button class="button button-secondary"
              @click="resetFilters">Reset explorer</button>
          </div>
          <div v-if="visibleCount < filtered.length" class="load-more"><button class="button button-secondary"
              @click="visibleCount += 6">Show more research
              <ChevronDown :size="16" />
            </button></div>
        </div>
      </section>

      <section id="strategy" class="section strategy-section">
        <div class="public-container">
          <div class="section-heading split-heading light-heading">
            <div><span class="eyebrow">MHRDC OPERATIONAL PLAN</span>
              <h2>Nine objectives.<br><em>One regional direction.</em></h2>
            </div>
            <p>Every proposal is connected to a strategic objective and accountable committee, making regional
              priorities visible from submission through completion.</p>
          </div>
          <div class="strategy-grid">
            <article v-for="item in (showAllObjectives ? overview?.alignment : overview?.alignment?.slice(0, 6)) || []"
              :key="item.code">
              <div><span>{{ item.code }}</span><strong>{{ item.current }} <small>linked</small></strong></div>
              <h3>{{ item.name }}</h3>
              <p>{{ item.focus }}</p>
              <footer>{{ item.committee }}</footer>
            </article>
          </div>
          <button v-if="overview?.alignment?.length > 6" class="strategy-more"
            @click="showAllObjectives = !showAllObjectives">{{ showAllObjectives ? 'Show fewer objectives' : 'View all nine objectives' }}
            <ChevronDown :class="{ rotated: showAllObjectives }" :size="16" />
          </button>
        </div>
      </section>

      <section id="about" class="section public-container about-section">
        <div class="about-panel">
          <div class="about-copy"><span class="eyebrow">BUILT FOR CONSORTIUM WORK</span>
            <h2>A system for coordination,<br>not another spreadsheet.</h2>
            <p>MinSU CMI brings proposal management, researcher records, compliance, strategic planning, and user
              administration into a secure, role-aware portal.</p>
            <div class="about-checks"><span>
                <CheckCircle2 /> Researcher self-service
              </span><span>
                <CheckCircle2 /> Complete admin operations
              </span><span>
                <CheckCircle2 /> Persistent account sessions
              </span><span>
                <CheckCircle2 /> Auditable record changes
              </span></div>
            <RouterLink class="button button-primary button-large" to="/register">Join the research network
              <ArrowRight :size="17" />
            </RouterLink>
          </div>
          <div class="about-emblem">
            <BookOpen :size="50" /><strong>CMI</strong><span>Consortium Member<br>Institutions</span>
            <div>MIMAROPA · PHILIPPINES</div>
          </div>
        </div>
      </section>
    </main>

    <footer class="public-footer">
      <div class="public-container footer-grid">
        <div>
          <BrandMark light />
          <p>Connecting regional research, institutional expertise, and public impact.</p>
        </div>
        <div><strong>Explore</strong><button @click="scrollTo('research')">Research portfolio</button><button
            @click="scrollTo('strategy')">Strategic objectives</button><button @click="scrollTo('how-it-works')">How it
            works</button></div>
        <div><strong>Portal access</strong>
          <RouterLink to="/login">Sign in</RouterLink>
          <RouterLink to="/register">Researcher registration</RouterLink><span>Administrator access is assigned</span>
        </div>
      </div>
      <div class="public-container footer-bottom"><span>© 2026 MinSU CMI Research Portal</span><span>Mindoro State
          University · MIMAROPA</span></div>
    </footer>

    <ModalDialog v-if="selected" :title="selected.title" :eyebrow="`${selected.id} · ${code(selected)}`" wide
      @close="selected = null">
      <div class="public-detail-status">
        <StatusBadge :value="selected.status" /><span>{{ selected.committee }}</span>
      </div>
      <div class="detail-section">
        <h3>Research abstract</h3>
        <p class="detail-abstract">{{ selected.abstract }}</p>
      </div>
      <dl class="detail-grid">
        <div>
          <dt>Institution</dt>
          <dd>{{ selected.institution }}</dd>
        </div>
        <div>
          <dt>Principal investigator</dt>
          <dd>{{ selected.investigator }}</dd>
        </div>
        <div>
          <dt>Research theme</dt>
          <dd>{{ selected.theme || 'Not specified' }}</dd>
        </div>
        <div>
          <dt>Strategic objective</dt>
          <dd>{{ selected.objective }}</dd>
        </div>
      </dl>
      <template #footer><button class="button button-secondary" @click="selected = null">Close</button>
        <RouterLink class="button button-primary" to="/register">Submit your own proposal
          <ArrowRight :size="15" />
        </RouterLink>
      </template>
    </ModalDialog>
  </div>
</template>
