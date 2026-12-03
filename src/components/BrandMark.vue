<script setup>
defineProps({ compact: Boolean, light: Boolean })
</script>

<template>
  <span class="brand-mark" :class="{ compact, light }">
    <img src="/logo.png" alt="" />
    <span v-if="!compact" class="brand-copy">
      <strong>MinSU <span>CMI</span></strong>
      <small>Research Portal</small>
    </span>
  </span>
</template>

<style scoped>
.brand-mark { display: inline-flex; align-items: center; gap: 11px; color: #d9f99d; }
.brand-mark img { width: 43px; height: 43px; flex: 0 0 auto; object-fit: contain; }
.brand-copy { display: grid; line-height: 1; gap: 5px; }
.brand-copy strong { font-size: 19px; letter-spacing: -.55px; color: #153b32; }
.brand-copy strong span { color: #39816d; }
.brand-copy small { color: #6c7d76; font-size: 9px; text-transform: uppercase; letter-spacing: 1.7px; font-weight: 700; }
.brand-mark.light .brand-copy strong { color: #f4f8ef; }
.brand-mark.light .brand-copy strong span { color: #d9f99d; }
.brand-mark.light .brand-copy small { color: #9eb7ad; }
.brand-mark.compact img { width: 39px; height: 39px; }
</style>
