<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { X, Building2, UserRound, Crosshair, Flag, ShieldCheck, Mail, ArrowUpRight, FileText } from 'lucide-vue-next'
import { objectiveCode, objectiveName, shortCmi } from '../utils/format'

const props = defineProps({
  proposal: { type: Object, required: true },
  researcher: { type: Object, default: null },
})
const emit = defineEmits(['close', 'viewResearcher'])
const objective = computed(() => objectiveCode(props.proposal.objective))
const closeOnBackdrop = event => { if (event.target === event.currentTarget) emit('close') }
const onKey = event => { if (event.key === 'Escape') emit('close') }

onMounted(() => { document.body.classList.add('modal-open'); window.addEventListener('keydown', onKey) })
onBeforeUnmount(() => { document.body.classList.remove('modal-open'); window.removeEventListener('keydown', onKey) })
</script>

<template>
  <Teleport to="body">
    <div class="drawer-backdrop" @click="closeOnBackdrop">
      <aside class="proposal-drawer" role="dialog" aria-modal="true" :aria-label="proposal.title">
        <div class="drawer-topbar">
          <span class="mono-id">{{ proposal.id }}</span>
          <button class="icon-button" aria-label="Close proposal details" @click="emit('close')"><X :size="20" /></button>
        </div>
        <div class="drawer-scroll">
          <div class="drawer-badges">
            <span class="status-badge" :class="proposal.status.toLowerCase()">{{ proposal.status }}</span>
            <span class="soft-badge">{{ proposal.committee }}</span>
          </div>
          <h2>{{ proposal.title }}</h2>
          <div class="drawer-lead">
            <Building2 :size="17" /><span>{{ proposal.cmi }}</span>
          </div>

          <section class="abstract-block">
            <div class="section-kicker"><FileText :size="15" /> Executive abstract</div>
            <p>{{ proposal.abstract || 'No executive abstract has been provided in the source sheet.' }}</p>
          </section>

          <section class="detail-section">
            <h3>Research alignment</h3>
            <div class="alignment-ticket">
              <span class="objective-code">{{ objective }}</span>
              <div><strong>{{ objectiveName(proposal.objective) }}</strong><p>{{ proposal.initiative }}</p></div>
            </div>
            <dl class="detail-list">
              <div><dt><Crosshair :size="15" /> NUHRA priority theme</dt><dd>{{ proposal.theme || 'Not specified' }}</dd></div>
              <div><dt><Flag :size="15" /> Lead committee</dt><dd>{{ proposal.committee || 'Not assigned' }}</dd></div>
              <div><dt><ShieldCheck :size="15" /> Ethics clearance</dt><dd><span class="ethics-text" :class="proposal.ethics.toLowerCase().replace(' ', '-')">{{ proposal.ethics || 'Not reported' }}</span></dd></div>
            </dl>
          </section>

          <section class="detail-section investigator-section">
            <h3>Principal investigator</h3>
            <div class="investigator-line">
              <span class="avatar avatar-green"><UserRound :size="20" /></span>
              <div><strong>{{ proposal.investigator }}</strong><span>{{ shortCmi(proposal.cmi) }}</span></div>
              <a v-if="researcher?.email" class="icon-button" :href="`mailto:${researcher.email}`" aria-label="Email principal investigator"><Mail :size="18" /></a>
            </div>
            <button v-if="researcher" class="text-link" @click="emit('viewResearcher', researcher.name)">View related proposals <ArrowUpRight :size="15" /></button>
            <p v-else class="muted-note">A matching profile is not yet available in the researcher directory.</p>
          </section>

          <section class="not-reported">
            <strong>Financial & milestone data</strong>
            <p>Approved budget, disbursement, dates, and project risk have not been populated for this proposal in the source workbook.</p>
          </section>
        </div>
      </aside>
    </div>
  </Teleport>
</template>
