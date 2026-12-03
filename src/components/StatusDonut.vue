<script setup>
import { computed } from 'vue'

const props = defineProps({ proposals: { type: Array, required: true } })
const colors = { Ongoing: '#1f6b58', Completed: '#d7f774', Proposed: '#ed8a62' }
const segments = computed(() => {
  const total = props.proposals.length || 1
  let offset = 0
  return ['Ongoing', 'Completed', 'Proposed'].map(status => {
    const count = props.proposals.filter(item => item.status === status).length
    const length = (count / total) * 100
    const segment = { status, count, color: colors[status], length, offset }
    offset += length
    return segment
  })
})
</script>

<template>
  <div class="donut-layout">
    <div class="donut-wrap">
      <svg class="donut" viewBox="0 0 42 42" role="img" aria-label="Proposal status distribution">
        <circle class="donut-track" cx="21" cy="21" r="15.915" fill="none" stroke-width="5" />
        <circle
          v-for="segment in segments"
          :key="segment.status"
          cx="21" cy="21" r="15.915" fill="none"
          :stroke="segment.color" stroke-width="5"
          :stroke-dasharray="`${segment.length} ${100 - segment.length}`"
          :stroke-dashoffset="25 - segment.offset"
        />
      </svg>
      <div class="donut-center"><strong>{{ proposals.length }}</strong><span>total</span></div>
    </div>
    <div class="donut-legend">
      <div v-for="segment in segments" :key="segment.status">
        <span class="legend-dot" :style="{ background: segment.color }" />
        <span>{{ segment.status }}</span>
        <strong>{{ segment.count }}</strong>
      </div>
    </div>
  </div>
</template>
