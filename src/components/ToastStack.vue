<script setup>
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-vue-next'
import { toasts, dismissToast } from '../lib/toast.js'
</script>

<template>
  <Teleport to="body">
    <div class="toast-stack" aria-live="polite" aria-atomic="false">
      <div v-for="toast in toasts" :key="toast.id" class="app-toast" :class="`toast-${toast.type}`" role="status">
        <CheckCircle2 v-if="toast.type === 'success'" :size="19" />
        <AlertCircle v-else-if="toast.type === 'error'" :size="19" />
        <Info v-else :size="19" />
        <span>{{ toast.message }}</span>
        <button aria-label="Dismiss notification" @click="dismissToast(toast.id)"><X :size="16" /></button>
      </div>
    </div>
  </Teleport>
</template>
