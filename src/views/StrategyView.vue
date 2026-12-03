<script setup>
import { computed } from 'vue'
import { ArrowRight, ArrowUpRight, CircleAlert, Landmark, Network, Target } from 'lucide-vue-next'
import { committees, objectives } from '../data/portfolio'
import { formatPeso, fullPeso } from '../utils/format'

const props = defineProps({ proposals: Array })
const emit = defineEmits(['objective', 'committee'])
const stats = computed(() => objectives.map(item => ({ ...item, fullName: `${item.code}: ${item.name}`, linked: props.proposals.filter(p => p.objective === `${item.code}: ${item.name}`).length })))
const committeeStats = computed(() => committees.map(item => ({ ...item, linked: props.proposals.filter(p => p.committee === item.code).length })))
const maxLinked = computed(() => Math.max(...stats.value.map(item => item.linked), 1))
const totalBenchmark = computed(() => objectives.reduce((sum, item) => sum + item.benchmark, 0))
const totalPlanned = computed(() => objectives.reduce((sum, item) => sum + item.planned, 0))
</script>

<template>
  <div class="view strategy-view">
    <section class="strategy-hero">
      <div><p class="eyebrow light"><span class="eyebrow-line" /> MHRDC operational plan</p><h1>Nine objectives.<br><em>One shared direction.</em></h1><p>Compare the consortium’s operational commitments with the live composition of the CMI proposal portfolio.</p></div>
      <div class="strategy-hero-metrics"><div><span>Linked now</span><strong>{{ proposals.length }}</strong><small>portfolio proposals</small></div><div><span>Plan programs</span><strong>{{ totalPlanned }}</strong><small>operational target</small></div><div><span>Benchmark</span><strong>{{ formatPeso(totalBenchmark) }}</strong><small>not disbursed funds</small></div></div>
    </section>

    <section class="strategy-section">
      <header class="section-heading"><div><p class="section-kicker">Alignment map</p><h2>Strategic objectives</h2><p>Select any objective to inspect its proposal portfolio.</p></div><Target :size="27" /></header>
      <div class="objective-list">
        <button v-for="item in stats" :key="item.code" class="objective-row" @click="emit('objective', item.fullName)">
          <span class="objective-number">{{ item.code.replace('SO', '') }}</span>
          <span class="objective-main"><span class="objective-title-line"><strong>{{ item.name }}</strong><span class="soft-badge">{{ item.committee }}</span></span><small>{{ item.focus }}</small><span class="objective-progress"><span :style="{ width: `${Math.max(3, (item.linked / maxLinked) * 100)}%` }" /></span></span>
          <span class="objective-plan"><small>Plan</small><strong>{{ item.planned }}</strong><span>programs</span></span>
          <span class="objective-linked"><small>Linked</small><strong>{{ String(item.linked).padStart(2, '0') }}</strong><span>proposals</span></span>
          <span class="objective-budget"><small>Benchmark</small><strong>{{ formatPeso(item.benchmark) }}</strong><span>{{ fullPeso(item.benchmark) }}</span></span>
          <ArrowUpRight class="objective-arrow" :size="18" />
        </button>
      </div>
    </section>

    <section class="strategy-section committee-benchmarks">
      <header class="section-heading"><div><p class="section-kicker">Shared ownership</p><h2>Committee commitments</h2><p>Operational plan benchmarks alongside current portfolio coverage.</p></div><Network :size="27" /></header>
      <div class="committee-table-wrap">
        <table class="committee-table"><thead><tr><th>Committee</th><th>Plan programs</th><th>Linked proposals</th><th>Budget benchmark</th><th><span class="sr-only">Open</span></th></tr></thead><tbody><tr v-for="item in committeeStats" :key="item.code" @click="emit('committee', item.code)"><td><strong>{{ item.code }}</strong><span>{{ item.name }}</span></td><td>{{ item.planned }}</td><td><strong>{{ item.linked }}</strong></td><td>{{ fullPeso(item.benchmark) }}</td><td><button aria-label="View committee proposals"><ArrowRight :size="17" /></button></td></tr></tbody></table>
      </div>
    </section>

    <div class="data-disclaimer"><CircleAlert :size="16" /><p><strong>How to read this page:</strong> “Plan programs” and “benchmark” are operational-plan figures. “Linked proposals” are calculated directly from the CMI masterlist. A zero benchmark means no amount was allotted in the reference plan—not that research has no value or expenditure.</p></div>
  </div>
</template>
