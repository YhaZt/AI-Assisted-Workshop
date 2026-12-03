import { reactive } from 'vue'

export const sheetConnectState = reactive({
  open: false,
  reason: '',
  error: '',
  resolve: null,
})

export function requestGoogleSheetConnect(reason = '') {
  return new Promise(resolve => {
    Object.assign(sheetConnectState, {
      open: true,
      reason: reason || 'Connect your Google account so this change is saved directly to your Google Sheets workbook.',
      error: '',
      resolve,
    })
  })
}

export function settleSheetConnect(connected) {
  const fn = sheetConnectState.resolve
  sheetConnectState.open = false
  sheetConnectState.error = ''
  sheetConnectState.resolve = null
  if (fn) fn(Boolean(connected))
}
