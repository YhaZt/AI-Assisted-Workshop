<script setup>
import { FileSpreadsheet } from 'lucide-vue-next'
import ModalDialog from './ModalDialog.vue'
import GoogleSignInButton from './GoogleSignInButton.vue'
import { googleAuth, googleSignIn } from '../lib/googleAuth.js'
import { settleSheetConnect, sheetConnectState } from '../lib/sheetConnect.js'

async function connectAndContinue() {
  sheetConnectState.error = ''
  try {
    await googleSignIn()
    settleSheetConnect(true)
  } catch (err) {
    sheetConnectState.error = err?.message || 'Unable to connect Google Sheets.'
  }
}
</script>

<template>
  <ModalDialog
    v-if="sheetConnectState.open"
    title="Connect Google Sheets to save"
    eyebrow="GOOGLE SHEETS WRITE ACCESS"
    @close="settleSheetConnect(false)"
  >
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <p style="margin: 0; line-height: 1.55;">
        {{ sheetConnectState.reason }}
      </p>
      <div style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 10px; background: rgba(18, 60, 50, 0.06); font-size: 0.9rem;">
        <FileSpreadsheet :size="18" style="color: #123c32; flex-shrink: 0; margin-top: 2px;" />
        <span>Sign in with a Google account that has <strong>Editor</strong> access to your spreadsheet. Your portal changes will be written immediately after authorization.</span>
      </div>
      <div v-if="sheetConnectState.error" class="form-error" role="alert">
        {{ sheetConnectState.error }}
      </div>
    </div>
    <template #footer>
      <button class="button button-secondary" type="button" :disabled="googleAuth.loading" @click="settleSheetConnect(false)">Cancel</button>
      <div style="min-width: 210px;">
        <GoogleSignInButton
          :label="googleAuth.loading ? 'Connecting…' : 'Sign in with Google'"
          :disabled="googleAuth.loading"
          @click="connectAndContinue"
        />
      </div>
    </template>
  </ModalDialog>
</template>
