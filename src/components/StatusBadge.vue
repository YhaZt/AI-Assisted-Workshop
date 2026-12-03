<script setup>
defineProps({ value: { type: String, default: '' } })
</script>

<template>
  <span class="status-badge" :class="`status-${value.toLowerCase().replaceAll(' ', '-').replaceAll('_', '-')}`">
    <span></span>{{ value || 'Not set' }}
  </span>
</template>
