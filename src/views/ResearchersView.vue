<script setup>
import { computed, ref } from 'vue'
import { ArrowUpRight, BookOpenCheck, ChevronDown, GraduationCap, Mail, Search, UserRoundSearch, UsersRound } from 'lucide-vue-next'
import { initials, shortCmi } from '../utils/format'

const props = defineProps({ researchers: Array, proposals: Array })
const emit = defineEmits(['proposals'])
const query = ref('')
const institution = ref('All')
const degree = ref('All')
const institutions = computed(() => [...new Set(props.researchers.map(item => item.cmi))].sort())
const filtered = computed(() => props.researchers.filter(person => {
  const q = query.value.toLowerCase().trim()
  const matchesQuery = !q || [person.name, person.id, person.cmi, person.specialization].join(' ').toLowerCase().includes(q)
  return matchesQuery && (institution.value === 'All' || person.cmi === institution.value) && (degree.value === 'All' || person.degree === degree.value)
}))
const proposalCount = name => props.proposals.filter(item => item.investigator === name).length
const citationTotal = computed(() => props.researchers.reduce((sum, item) => sum + (Number(item.citations) || 0), 0))
const withEmail = computed(() => props.researchers.filter(item => item.email).length)
</script>

<template>
  <div class="view researchers-view">
    <section class="page-title-row">
      <div><p class="eyebrow"><span class="eyebrow-line" /> CMI expertise network</p><h1>Researcher directory</h1><p>Meet the investigators behind the region’s linked research portfolio.</p></div>
      <div class="directory-stamp"><UsersRound :size="22" /><div><strong>{{ researchers.length }}</strong><span>directory profiles</span></div></div>
    </section>

    <section class="researcher-summary">
      <div><span>Institutions represented</span><strong>{{ institutions.length }}</strong></div>
      <div><span>Doctorate profiles</span><strong>{{ researchers.filter(item => item.degree === 'Ph.D.').length }}</strong></div>
      <div><span>Reported citations</span><strong>{{ citationTotal }}</strong><small>Only 2 profiles currently report metrics</small></div>
      <div><span>Contact details</span><strong>{{ withEmail }}</strong><small>Profiles with a listed email</small></div>
    </section>

    <section class="directory-controls">
      <label class="search-field"><Search :size="19" /><input v-model="query" type="search" placeholder="Search name or specialization…" aria-label="Search researchers" /></label>
      <label class="directory-select"><span>Institution</span><div class="select-wrap"><select v-model="institution"><option>All</option><option v-for="item in institutions" :key="item">{{ item }}</option></select><ChevronDown :size="14" /></div></label>
      <label class="directory-select"><span>Degree</span><div class="select-wrap"><select v-model="degree"><option>All</option><option>Ph.D.</option><option>MSc</option></select><ChevronDown :size="14" /></div></label>
      <span class="directory-result">{{ filtered.length }} {{ filtered.length === 1 ? 'person' : 'people' }}</span>
    </section>

    <section v-if="filtered.length" class="researcher-grid">
      <article v-for="(person, index) in filtered" :key="person.id" class="researcher-card">
        <div class="researcher-card-top"><span class="avatar" :class="`avatar-${index % 4}`">{{ initials(person.name) }}</span><span class="researcher-index">{{ person.id }}</span></div>
        <h2>{{ person.name }}</h2>
        <p class="researcher-cmi">{{ person.cmi }}</p>
        <div class="specialization"><GraduationCap :size="16" /><span>{{ person.specialization || `${person.degree} · Specialization not reported` }}</span></div>
        <div class="researcher-metrics"><div><span>Citations</span><strong>{{ person.citations || '—' }}</strong></div><div><span>h-index</span><strong>{{ person.hIndex || '—' }}</strong></div><div><span>Proposals</span><strong>{{ proposalCount(person.name) }}</strong></div></div>
        <div class="researcher-card-actions">
          <button :disabled="!proposalCount(person.name)" @click="emit('proposals', person.name)">View research <ArrowUpRight :size="15" /></button>
          <a v-if="person.email" :href="`mailto:${person.email}`" :aria-label="`Email ${person.name}`"><Mail :size="17" /></a>
          <span v-else class="no-email" title="No email listed"><Mail :size="17" /></span>
        </div>
      </article>
    </section>
    <section v-else class="empty-state"><span><UserRoundSearch :size="28" /></span><h2>No researchers found</h2><p>Try another name, institution, or degree.</p><button class="button button-secondary" @click="query = ''; institution = 'All'; degree = 'All'">Reset directory</button></section>
    <div class="directory-note"><BookOpenCheck :size="17" /><p>The directory currently contains {{ researchers.length }} of {{ new Set(proposals.map(item => item.investigator)).size }} named principal investigators. Missing citation and h-index values are shown as “—”, never as zero.</p></div>
  </div>
</template>
