<script setup>
import { onBeforeUnmount, onMounted, watch, nextTick, ref } from 'vue'
import { X } from 'lucide-vue-next'

const props = defineProps({ title: String, eyebrow: String, wide: Boolean, full: Boolean })
const emit = defineEmits(['close'])
const panel = ref(null)

function onKey(event) { if (event.key === 'Escape') emit('close') }
onMounted(() => {
  document.addEventListener('keydown', onKey)
  document.body.classList.add('modal-open')
  nextTick(() => panel.value?.focus())
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  document.body.classList.remove('modal-open')
})
watch(() => props.title, () => nextTick(() => panel.value?.focus()))
</script>

<template>
  <Teleport to="body">
    <div class="modal-backdrop" @mousedown.self="emit('close')">
      <section ref="panel" class="modal-panel" :class="{ 'modal-wide': wide, 'modal-full': full }" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
        <header class="modal-heading">
          <div><span v-if="eyebrow" class="eyebrow">{{ eyebrow }}</span><h2>{{ title }}</h2></div>
          <button class="icon-button" aria-label="Close dialog" @click="emit('close')"><X :size="20" /></button>
        </header>
        <div class="modal-body"><slot /></div>
        <footer v-if="$slots.footer" class="modal-footer"><slot name="footer" /></footer>
      </section>
    </div>
  </Teleport>
</template>
