<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowUpRight, FileText, Search, UserRound, X } from 'lucide-vue-next'
import { initials, objectiveCode, shortCmi } from '../utils/format'

const props = defineProps({ proposals: Array, researchers: Array })
const emit = defineEmits(['close', 'proposal', 'researcher'])
const query = ref('')
const input = ref(null)
const results = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  const proposalResults = props.proposals.filter(p => [p.id, p.title, p.investigator, p.cmi, p.objective].join(' ').toLowerCase().includes(q)).slice(0, 6).map(item => ({ type: 'proposal', item }))
  const researcherResults = props.researchers.filter(r => [r.name, r.cmi, r.specialization].join(' ').toLowerCase().includes(q)).slice(0, 4).map(item => ({ type: 'researcher', item }))
  return [...proposalResults, ...researcherResults].slice(0, 8)
})
const onKey = event => { if (event.key === 'Escape') emit('close') }
onMounted(async () => { document.body.classList.add('modal-open'); window.addEventListener('keydown', onKey); await nextTick(); input.value?.focus() })
onBeforeUnmount(() => { document.body.classList.remove('modal-open'); window.removeEventListener('keydown', onKey) })
</script>

<template>
  <Teleport to="body">
    <div class="command-backdrop" @click="event => event.target === event.currentTarget && emit('close')">
      <div class="command-panel" role="dialog" aria-modal="true" aria-label="Search the portfolio">
        <div class="command-input"><Search :size="21" /><input ref="input" v-model="query" placeholder="Search proposals, investigators, institutions…" aria-label="Search" /><button class="icon-button" @click="emit('close')" aria-label="Close search"><X :size="18" /></button></div>
        <div v-if="!query" class="command-empty"><span>Quick search</span><p>Find any proposal, researcher, institution, or strategic objective.</p><div><kbd>ESC</kbd> to close</div></div>
        <div v-else-if="query && !results.length" class="command-empty"><span>No matches</span><p>Try a project ID, investigator surname, or institution.</p></div>
        <div v-else class="command-results">
          <button v-for="result in results" :key="`${result.type}-${result.item.id}`" @click="emit(result.type, result.item)">
            <span v-if="result.type === 'proposal'" class="result-icon"><FileText :size="18" /></span>
            <span v-else class="avatar avatar-small">{{ initials(result.item.name) }}</span>
            <span class="result-copy"><strong>{{ result.type === 'proposal' ? result.item.title : result.item.name }}</strong><small>{{ result.type === 'proposal' ? `${result.item.id} · ${shortCmi(result.item.cmi)} · ${objectiveCode(result.item.objective)}` : `${result.item.id} · ${shortCmi(result.item.cmi)}` }}</small></span>
            <ArrowUpRight :size="17" />
          </button>
        </div>
        <div class="command-footer"><span>CMI Master Portfolio</span><span>{{ proposals.length }} proposals · {{ researchers.length }} researchers</span></div>
      </div>
    </div>
  </Teleport>
</template>
