import { clearGoogleAccessToken, getGoogleAccessToken } from './googleAuth.js'
import { confirmSheetMutation } from './sheetConfirm.js'
import { requestGoogleSheetConnect } from './sheetConnect.js'

export class ApiError extends Error {
  constructor(message, status, fields, code = '') {
    super(message)
    this.status = status
    this.fields = fields || {}
    this.code = code
  }
}

let serverSheetWriteReady = false
let serverSheetWriteMode = 'oauth-required'

export function setServerSheetWriteState(sheetWrite) {
  if (!sheetWrite) return
  serverSheetWriteMode = sheetWrite.mode || 'oauth-required'
  serverSheetWriteReady = sheetWrite.mode === 'service-account' || sheetWrite.mode === 'apps-script'
}

const isSheetMutation = (path, method) => {
  const m = String(method || 'GET').toUpperCase()
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(m)) return false
  if (path === '/auth/login' || path === '/auth/logout' || path === '/admin/sync-sheets') return false
  return true
}

export async function api(path, options = {}, _retried = false) {
  const method = (options.method || 'GET').toUpperCase()
  const mutatesSheet = isSheetMutation(path, method)
  let googleToken = getGoogleAccessToken()

  if (mutatesSheet && !googleToken && !serverSheetWriteReady && serverSheetWriteMode === 'oauth-required' && typeof window !== 'undefined') {
    const connected = await requestGoogleSheetConnect()
    if (!connected) {
      throw new ApiError('Save cancelled — connect Google Sheets first so changes are saved to your spreadsheet.', 0, {}, 'GOOGLE_AUTH_CANCELLED')
    }
    googleToken = getGoogleAccessToken()
  }

  if (googleToken && mutatesSheet && typeof window !== 'undefined' && !options._skipConfirm) {
    const confirmed = await confirmSheetMutation(path, method)
    if (!confirmed) throw new ApiError('Google Sheets update cancelled.', 0)
  }

  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(googleToken ? { 'X-Google-Access-Token': googleToken } : {}),
    ...options.headers,
  }

  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (data?.sheetWrite) {
    setServerSheetWriteState(data.sheetWrite)
  }

  if (
    !_retried
    && mutatesSheet
    && typeof window !== 'undefined'
    && (data?.code === 'GOOGLE_AUTH_REQUIRED' || data?.code === 'GOOGLE_TOKEN_EXPIRED')
  ) {
    clearGoogleAccessToken()
    const reconnected = await requestGoogleSheetConnect(data.error)
    if (!reconnected) {
      throw new ApiError('Save cancelled — connect Google Sheets to write changes to your spreadsheet.', response.status, {}, data.code)
    }
    return api(path, { ...options, _skipConfirm: true }, true)
  }

  const isPortalUnauthorized = response.status === 401
    && path !== '/auth/login'
    && data?.code !== 'GOOGLE_TOKEN_EXPIRED'
    && data?.code !== 'GOOGLE_AUTH_REQUIRED'
  if (isPortalUnauthorized && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cmi:unauthorized'))
  }
  if (!response.ok) throw new ApiError(data.error || 'The request could not be completed.', response.status, data.fields, data.code || '')
  return data
}

export function notifySheetResult(notifyFn, result, syncedMessage, localPrefix = syncedMessage) {
  if (result?.sheetSynced === false) {
    notifyFn(
      `${localPrefix} Saved in portal session only — NOT reflected in Google Sheets. Sign in with Google or configure a Service Account to save to the sheet.`,
      'error',
      7500,
    )
    return
  }
  notifyFn(syncedMessage)
}

export const formatDate = value => value ? new Intl.DateTimeFormat('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
}).format(new Date(value)) : 'Not recorded'

export const formatDateTime = value => value ? new Intl.DateTimeFormat('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
}).format(new Date(value)) : 'Not recorded'

export const formatMoney = value => new Intl.NumberFormat('en-PH', {
  style: 'currency', currency: 'PHP', maximumFractionDigits: 0,
}).format(Number(value || 0))

export function downloadCsv(filename, rows) {
  if (!rows.length) return
  const columns = Object.keys(rows[0])
  const escape = value => `"${String(value ?? '').replaceAll('"', '""')}"`
  const csv = [columns.map(escape).join(','), ...rows.map(row => columns.map(column => escape(row[column])).join(','))].join('\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
