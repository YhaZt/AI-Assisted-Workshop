<script setup>
import { AlertTriangle, FileSpreadsheet } from 'lucide-vue-next'
import ModalDialog from './ModalDialog.vue'
import { settleSheetConfirm, sheetConfirmState } from '../lib/sheetConfirm.js'
</script>

<template>
  <ModalDialog
    v-if="sheetConfirmState.open"
    :title="sheetConfirmState.title"
    eyebrow="GOOGLE SHEETS WRITE CONFIRMATION"
    @close="settleSheetConfirm(false)"
  >
    <div style="display: flex; flex-direction: column; gap: 12px;">
      <p style="margin: 0; line-height: 1.55;">{{ sheetConfirmState.message }}</p>
      <div style="display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 10px; background: rgba(18, 60, 50, 0.06); font-size: 0.9rem;">
        <AlertTriangle v-if="sheetConfirmState.destructive" :size="17" style="color: #b42318; flex-shrink: 0;" />
        <FileSpreadsheet v-else :size="17" style="color: #123c32; flex-shrink: 0;" />
        <span><strong>Target sheet(s):</strong> {{ sheetConfirmState.sheets }}</span>
      </div>
    </div>
    <template #footer>
      <button class="button button-secondary" type="button" @click="settleSheetConfirm(false)">Cancel</button>
      <button
        class="button"
        :class="sheetConfirmState.destructive ? 'button-danger' : 'button-primary'"
        type="button"
        @click="settleSheetConfirm(true)"
      >
        {{ sheetConfirmState.confirmLabel }}
      </button>
    </template>
  </ModalDialog>
</template>
